import { gunzipSync, gzipSync } from 'fflate'
import { compressText, expandText } from './arithmetic.ts'
import type { Bytes } from './pixels.ts'
import type { Predict } from './predictor.ts'

export const PASSAGE =
  'The wings of the butterfly are blue. The wings of the butterfly are bright. The wings of the butterfly are gone.'
export const NOISE_SEED = 2026

/** xorshift32. Printable ASCII, 64 equiprobable choices under uniform six-bit draws. */
export function scramble(length: number, seed = NOISE_SEED) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let state = seed
  let text = ''
  for (let i = 0; i < length; i++) {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    text += alphabet[state >>> 26]
  }
  return text
}

export function codeMessage(text: string, predict: Predict) {
  const input = new TextEncoder().encode(text)
  const coded = compressText(input, predict)
  const gz = new Uint8Array(gzipSync(input, { mtime: 0, level: 6 }))
  const decoded = expandText(coded.wire, predict)
  const equal = (bytes: Uint8Array) =>
    input.length === bytes.length && input.every((b, i) => b === bytes[i])
  if (!equal(decoded) || !equal(gunzipSync(gz))) throw new Error('Text failed the byte comparison')
  return { input, ...coded, gz, decoded }
}

export function byteName(byte: number) {
  if (byte === 32) return 'space'
  if (byte === 10) return 'line break'
  if (byte >= 33 && byte <= 126) return String.fromCharCode(byte)
  return `0x${byte.toString(16).padStart(2, '0').toUpperCase()}`
}

export function predictionAt(data: Bytes, index: number, predict: Predict) {
  const cdf = predict(data, index)
  const options = Array.from({ length: 256 }, (_, i) => ({
    byte: i,
    p: (cdf[i + 1] - cdf[i]) / cdf[256],
  }))
  return options.sort((a, b) => b.p - a.p).slice(0, 3)
}
