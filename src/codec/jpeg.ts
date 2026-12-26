import decode, { init as initDecoder } from '@jsquash/jpeg/decode.js'
import encode, { init as initEncoder } from '@jsquash/jpeg/encode.js'
import { type Bytes, fromImageData, measure, type Raster, type Result, rgba } from './pixels.ts'

export type JpegSetting = { quality: number } | { target: number }

let ready: Promise<unknown> | undefined

/** Supply the local WASM files explicitly, both in Node tests and in the worker. */
export function initJpeg(encoder: Bytes, decoder: Bytes) {
  ready = Promise.all([
    initEncoder({ wasmBinary: encoder.buffer }),
    initDecoder({ wasmBinary: decoder.buffer }),
  ])
  return ready
}

export async function closestQuality(
  target: number,
  encodeSize: (quality: number) => Promise<number>,
) {
  if (!Number.isInteger(target) || target < 1) throw new Error('Invalid JPEG target')
  let lo = 1,
    hi = 100,
    best = 1,
    error = Infinity
  while (lo <= hi) {
    const q = Math.floor((lo + hi) / 2)
    const size = await encodeSize(q)
    if (Math.abs(size - target) < error) {
      best = q
      error = Math.abs(size - target)
    }
    if (size === target) break
    if (size > target) hi = q - 1
    else lo = q + 1
  }
  return best
}

export function jpegEncoder(source: Raster) {
  const input = {
    width: source.width,
    height: source.height,
    data: rgba(source),
    colorSpace: 'srgb',
  } as ImageData
  const cache = new Map<number, Bytes>()
  async function encoded(quality: number) {
    const previous = cache.get(quality)
    if (previous) return previous
    const file = new Uint8Array(await encode(input, { quality }))
    cache.set(quality, file)
    if (cache.size > 20) cache.delete(cache.keys().next().value as number)
    return file
  }
  return async (setting: JpegSetting): Promise<Result> => {
    if (!ready) throw new Error('JPEG requires WebAssembly and both codec files.')
    await ready
    const quality =
      'quality' in setting
        ? setting.quality
        : await closestQuality(setting.target, async (q) => (await encoded(q)).length)
    if (!Number.isInteger(quality) || quality < 1 || quality > 100)
      throw new Error('Invalid JPEG quality')
    const wire = (await encoded(quality)).slice()
    const decoded = fromImageData(await decode(wire.buffer))
    return { wire, decoded, quality, metrics: measure(source, decoded) }
  }
}
