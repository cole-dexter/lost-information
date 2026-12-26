import type { Bytes } from './pixels.ts'

export const MODEL_BYTES = 32024
export type Predict = (prefix: Bytes, end: number) => Uint32Array

/** Read the frozen network from tools/train_language.py. The six context bytes are
 * ordered oldest first. Missing context uses row 256, a reserved start marker. */
export function predictor(model: Bytes): Predict {
  const view = new DataView(model.buffer, model.byteOffset, model.byteLength)
  if (model.length !== MODEL_BYTES || view.getUint32(0) !== 0x4d4c4d31)
    throw new Error('Invalid MLM1 model')
  let pos = 4
  function weights(size: number) {
    const array = new Int8Array(model.buffer, model.byteOffset + pos, size)
    pos += size
    return array
  }
  function integers(size: number) {
    const start = pos
    pos += size * 4
    return Int32Array.from({ length: size }, (_, i) => view.getInt32(start + 4 * i, true))
  }
  const embed = weights(257 * 16)
  const layer = weights(64 * 96)
  const bias = integers(64)
  const output = weights(256 * 64)
  const offset = integers(256)
  const table = integers(1025)
  if (table[0] !== 262144 || table.some((value, i) => value < 0 || (i > 0 && value > table[i - 1])))
    throw new Error('Invalid probability table')
  const context = new Int8Array(96)
  const hidden = new Int32Array(64)
  const scores = new Int32Array(256)
  return (prefix, end) => {
    // All arithmetic is integral. Denominators and intermediate products stay
    // below 2^53. No engine-specific exp/softmax in the bitstream path.
    for (let i = 0; i < 6; i++) {
      const start = (end + i < 6 ? 256 : prefix[end + i - 6]) * 16
      context.set(embed.subarray(start, start + 16), 16 * i)
    }
    for (let i = 0; i < 64; i++) {
      let sum = bias[i]
      for (let j = 0; j < 96; j++) sum += context[j] * layer[96 * i + j]
      hidden[i] = Math.max(0, Math.min(256, Math.floor((sum + 32) / 64)))
    }
    let max = -Infinity
    for (let i = 0; i < 256; i++) {
      let sum = offset[i]
      for (let j = 0; j < 64; j++) sum += hidden[j] * output[64 * i + j]
      scores[i] = sum
      max = Math.max(max, sum)
    }
    let total = 0
    for (let i = 0; i < 256; i++) {
      const gap = Math.min(1024, Math.floor((max - scores[i] + 64) / 128))
      scores[i] = table[gap]
      total += scores[i]
    }
    const cdf = new Uint32Array(257)
    // One reserved count per byte means even an unseen byte remains encodable.
    for (let i = 0; i < 256; i++) cdf[i + 1] = cdf[i] + 1 + Math.floor((32512 * scores[i]) / total)
    return cdf
  }
}
