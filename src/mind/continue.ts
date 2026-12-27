import type { Bytes } from '../codec/pixels.ts'
import { transformer, type Weights } from './transformer.ts'

export const STEPS = 12

/** Greedy byte generation. This interface cannot see the suffix or the wire.
 * Ties use the first byte in unsigned order, as in the forecast table. */
export function continuation(prefix: Bytes, weights: Weights) {
  if (prefix.length > 95) throw new Error('Unexpected prefix length')
  const predict = transformer(weights)
  const data = new Uint8Array(prefix.length + STEPS)
  data.set(prefix)
  for (let i = 0; i < prefix.length; i++) predict(data, i)
  const choices = []
  for (let i = prefix.length; i < data.length; i++) {
    const cdf = predict(data, i)
    let byte = 0,
      count = 0
    for (let b = 0; b < 256; b++) {
      const mass = cdf[b + 1] - cdf[b]
      if (mass > count) {
        byte = b
        count = mass
      }
    }
    data[i] = byte
    choices.push({ byte, count, total: cdf[256] })
  }
  return choices
}
