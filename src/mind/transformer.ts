import type { Bytes } from '../codec/pixels.ts'
import type { Predict } from '../codec/predictor.ts'

export const D = 32
export const WINDOW = 48
export const DEPTH = 3
export const HEADS = 4
export const SCALE = 1024
export const TRANSFORMER_BYTES = 56396
export const START = 256
const H = D / HEADS
const FF = 64

export type Trace = {
  position: number
  symbol: number
  // Residual stream after token + position and each complete block. All in units of 1/1024.
  states: Int32Array[]
  // One table per layer, head-major, position + 1 visible keys per head.
  attention: Int32Array[]
  logits: Int32Array
  cdf: Uint32Array
}

export function readTransformer(model: Bytes) {
  if (
    model.length !== TRANSFORMER_BYTES ||
    [77, 84, 70, 49, D, WINDOW, HEADS, DEPTH].some((b, i) => model[i] !== b)
  )
    throw new Error('Invalid MTF1 transformer')
  let offset = 8
  const view = new DataView(model.buffer, model.byteOffset, model.byteLength)
  function matrix(rows: number, cols: number) {
    const result = new Int8Array(model.buffer, model.byteOffset + offset, rows * cols)
    offset += result.length
    return result
  }
  function embeddings(rows: number) {
    const base = offset
    offset += D * rows * 2
    return Int32Array.from({ length: D * rows }, (_, i) => view.getInt16(base + 2 * i, true))
  }
  const token = embeddings(257)
  const position = embeddings(WINDOW)
  const blocks = Array.from({ length: DEPTH }, () => ({
    qkv: matrix(3 * D, D),
    out: matrix(D, D),
    up: matrix(FF, D),
    down: matrix(D, FF),
  }))
  const readout = matrix(256, D)
  const exp = Int32Array.from({ length: 1025 }, (_, i) => view.getUint32(offset + 4 * i, true))
  if (exp[0] !== 262144 || exp.some((v, i) => v < 0 || (i > 0 && exp[i - 1] < v)))
    throw new Error('Invalid MTF1 probability table')
  return { token, position, blocks, readout, exp }
}

export type Weights = ReturnType<typeof readTransformer>

// All products and accumulators fit in exact integer range. Half-integer ties round up.
// The integer root avoids relying on a particular platform's reciprocal square root.
function norm(input: Int32Array, result: Int32Array) {
  let squares = 0
  for (let i = 0; i < D; i++) squares += input[i] * input[i]
  const total = squares * D + D * D
  let root = Math.floor(Math.sqrt(total))
  if (root * root > total) root--
  if ((root + 1) * (root + 1) <= total) root++
  const half = Math.floor(root / 2)
  for (let i = 0; i < D; i++) result[i] = Math.floor((input[i] * 32768 + half) / root)
}

function project(
  input: Int32Array,
  matrix: Int8Array,
  result: Int32Array,
  skip = false,
  relu = false,
) {
  let k = 0
  for (let i = 0; i < result.length; i++) {
    let sum = 0
    for (let j = 0; j < input.length; j++) sum += matrix[k++] * input[j]
    const quantized = Math.floor((sum + 64) / 128) + (skip ? result[i] : 0)
    result[i] = Math.max(relu ? 0 : -16384, Math.min(16384, quantized))
  }
}

/** A new, sequential, causal key/value cache for each encoder or decoder.
 * Only the preceding byte is read. A hard reset replaces it with BOS every 48 targets. */
export function transformer(weights: Weights, trace?: Trace[]): Predict {
  const { token, position, blocks, readout, exp } = weights
  const memory = blocks.map(() => ({
    keys: new Int32Array(D * WINDOW),
    values: new Int32Array(D * WINDOW),
  }))
  const state = new Int32Array(D),
    scaled = new Int32Array(D),
    qkv = new Int32Array(3 * D)
  const joined = new Int32Array(D),
    hidden = new Int32Array(FF),
    scores = new Int32Array(WINDOW)
  const logits = new Int32Array(256)
  let next = 0

  return (prefix, end) => {
    if (end !== next || end > prefix.length) throw new Error('Run the decoder in byte order')
    next++
    const t = end % WINDOW
    const symbol = t === 0 ? START : prefix[end - 1]
    for (let i = 0; i < D; i++) state[i] = token[symbol * D + i] + position[t * D + i]
    const states = trace ? [state.slice()] : []
    const attention: Int32Array[] = []
    for (let layer = 0; layer < DEPTH; layer++) {
      const block = blocks[layer]
      const { keys, values } = memory[layer]
      norm(state, scaled)
      project(scaled, block.qkv, qkv)
      for (let j = 0; j < D; j++) {
        keys[t * D + j] = qkv[D + j]
        values[t * D + j] = qkv[2 * D + j]
      }
      const visible = trace ? new Int32Array(HEADS * (t + 1)) : null
      for (let h = 0; h < HEADS; h++) {
        const from = h * H
        let max = -Infinity
        for (let i = 0; i <= t; i++) {
          let dot = 0
          for (let j = from; j < from + H; j++) dot += qkv[j] * keys[i * D + j]
          // 46341 approximates 1024² × sqrt(8) / 64. Quantize scores to 1/64.
          scores[i] = Math.floor((dot + 23170) / 46341)
          max = Math.max(max, scores[i])
        }
        let total = 0
        for (let i = 0; i <= t; i++) {
          scores[i] = exp[Math.min(1024, max - scores[i])]
          total += scores[i]
          if (visible) visible[h * (t + 1) + i] = scores[i]
        }
        for (let j = from; j < from + H; j++) {
          let sum = 0
          for (let i = 0; i <= t; i++) sum += scores[i] * values[i * D + j]
          joined[j] = Math.floor((sum + Math.floor(total / 2)) / total)
        }
      }
      project(joined, block.out, state, true)
      norm(state, scaled)
      project(scaled, block.up, hidden, false, true)
      project(hidden, block.down, state, true)
      if (visible) {
        attention.push(visible)
        states.push(state.slice())
      }
    }
    norm(state, scaled)
    project(scaled, readout, logits)
    let high = -Infinity
    for (let i = 0; i < 256; i++) high = Math.max(high, logits[i])
    let total = 0
    const row = new Uint32Array(257)
    for (let i = 0; i < 256; i++) {
      row[i + 1] = exp[Math.min(1024, Math.floor((high - logits[i] + 8) / 16))]
      total += row[i + 1]
    }
    for (let i = 1; i <= 256; i++) row[i] = row[i - 1] + 1 + Math.floor((32512 * row[i]) / total)
    trace?.push({ position: t, symbol, states, attention, logits: logits.slice(), cdf: row })
    return row
  }
}

export function probability(row: Uint32Array, byte: number) {
  return (row[byte + 1] - row[byte]) / row[256]
}

export function attentionRow(trace: Trace, layer: number, head: number) {
  const n = trace.position + 1
  const values = trace.attention[layer].subarray(head * n, (head + 1) * n)
  const total = values.reduce((a, b) => a + b, 0)
  return Array.from(values, (x) => x / total)
}
