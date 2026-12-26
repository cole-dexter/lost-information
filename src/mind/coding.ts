import { gunzipSync, gzipSync } from 'fflate'
import {
  type ArithmeticModel,
  type CodingStep,
  compressText,
  expandText,
  MAX_MESSAGE,
} from '../codec/arithmetic.ts'
import type { Bytes } from '../codec/pixels.ts'
import { MODEL_BYTES, type Predict, predictor } from '../codec/predictor.ts'
import { TRANSFORMER_BYTES, type Trace, transformer, type Weights } from './transformer.ts'

export type Coder = ArithmeticModel | 'gzip'
export type Models = { weights: Weights; mlp: Bytes }
export const CODERS: Coder[] = ['gzip', 'context', 'mlp', 'transformer']
export const cost: Record<Coder, number> = {
  gzip: 0,
  context: 0,
  mlp: MODEL_BYTES,
  transformer: TRANSFORMER_BYTES,
}
export const NAMES = {
  gzip: 'Gzip',
  context: 'Adaptive pairs',
  mlp: 'Byte network',
  transformer: 'Transformer',
}
export const EXT = { gzip: 'txt.gz', context: 'mkt', mlp: 'mla', transformer: 'mtr' }

// A conditional KT estimator, starting fresh for every packet. Row 256 is start of message.
export function adaptive(): Predict {
  const counts = new Uint16Array(257 * 256)
  let next = 0
  return (data, i) => {
    if (i !== next || i > data.length) throw new Error('Read byte pairs sequentially')
    next++
    if (i) counts[256 * (i > 1 ? data[i - 2] : 256) + data[i - 1]]++
    const start = 256 * (i ? data[i - 1] : 256)
    const row = new Uint32Array(257)
    for (let b = 0; b < 256; b++) row[b + 1] = row[b] + 1 + 2 * counts[start + b]
    return row
  }
}

export function distribution(models: Models, coder: ArithmeticModel): Predict {
  if (coder === 'context') return adaptive()
  if (coder === 'mlp') return predictor(models.mlp)
  return transformer(models.weights)
}

export function verifyBytes(data: Bytes, recovered: Bytes) {
  if (data.length !== recovered.length || data.some((n, i) => n !== recovered[i]))
    throw new Error('Reconstruction failed to match the input bytes.')
}

export type Coded = {
  coder: Coder
  wire: Bytes
  header: number
  ideal: number | null
  bits: number
  padding: number
  probabilities: number[]
}

// A separate forward pass in a fresh decoder verifies every wire, including held-out inputs.
export function code(data: Bytes, models: Models, coder: Coder): Coded {
  if (data.length > MAX_MESSAGE) throw new Error('Message exceeds the exhibition limit')
  if (coder === 'gzip') {
    const wire = new Uint8Array(gzipSync(data, { mtime: 0, level: 6 }))
    verifyBytes(data, gunzipSync(wire))
    return {
      coder,
      wire,
      header: 18,
      ideal: null,
      bits: (wire.length - 18) * 8,
      padding: 0,
      probabilities: [],
    }
  }
  const packet = compressText(data, distribution(models, coder), coder)
  verifyBytes(data, expandText(packet.wire, distribution(models, coder), coder))
  return { coder, header: 8, padding: (packet.wire.length - 8) * 8 - packet.bits, ...packet }
}

export const PHRASES = [
  'The light on the wing is blue.',
  'The light on the wing is quartz.',
  'Café lights 🦋',
  'When the last pixel flickers, can the museum remember the colour of its wings?',
]

export function boundedText(input: string, limit: number) {
  const encoder = new TextEncoder()
  let n = 0,
    text = ''
  for (const char of input) {
    // An isolated UTF-16 surrogate would silently turn into U+FFFD on encode.
    if (char.length === 1 && char.charCodeAt(0) >= 0xd800 && char.charCodeAt(0) <= 0xdfff) break
    const k = encoder.encode(char).length
    if (k + n > limit) break
    n += k
    text += char
  }
  return text
}

export function follow(data: Bytes, weights: Weights) {
  const trace: Trace[] = []
  const predict = transformer(weights, trace)
  const intervals: CodingStep[] = []
  const packet = compressText(data, predict, 'transformer', intervals)
  // One additional prediction at end of prompt, never coded.
  predict(data, data.length)
  const decoded = expandText(packet.wire, transformer(weights), 'transformer')
  verifyBytes(data, decoded)
  const embeddings = trace.map(({ position, symbol, states }) => {
    const width = states[0].length
    return {
      token: weights.token.slice(symbol * width, (symbol + 1) * width),
      offset: weights.position.slice(position * width, (position + 1) * width),
    }
  })
  return { data, trace, packet, decoded, embeddings, intervals }
}
export type Thought = ReturnType<typeof follow>
