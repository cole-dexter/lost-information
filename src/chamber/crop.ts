import { measure, type Raster, raster } from '../codec/pixels.ts'

export const SIDE = 61

/** Odd, native-resolution square with exactly one centre pixel. Never interpolate
 * the measurement. Only the size of the canvas on the page changes. */
export function patch(frame: Raster, x: number, y: number) {
  const offset = (SIDE - 1) / 2
  const left = x - offset
  const top = y - offset
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    left < 0 ||
    top < 0 ||
    left + SIDE > frame.width ||
    top + SIDE > frame.height
  )
    throw new Error('Crop outside the photograph')
  const pixels = new Uint8Array(SIDE * SIDE * 3)
  for (let i = 0; i < SIDE; i++) {
    const start = ((top + i) * frame.width + left) * 3
    pixels.set(frame.rgb.subarray(start, start + 3 * SIDE), i * 3 * SIDE)
  }
  return raster(SIDE, SIDE, pixels)
}

export function comparePatch(ref: Raster, a: Raster, b: Raster) {
  const first = measure(ref, a).mae
  const second = measure(ref, b).mae
  return { first, second, best: first === second ? null : first < second ? 0 : 1 }
}

export function inspectCrop(frame: Raster, x: number, y: number) {
  const crop = patch(frame, x, y)
  const i = 3 * Math.floor((SIDE * SIDE) / 2)
  return { crop, rgb: Array.from(crop.rgb.subarray(i, i + 3)) }
}

export function cropError(
  ref: ReturnType<typeof inspectCrop>,
  result: ReturnType<typeof inspectCrop>,
) {
  const pixel = ref.rgb.reduce((sum, channel, i) => sum + Math.abs(channel - result.rgb[i]), 0) / 3
  return { pixel, square: measure(ref.crop, result.crop).mae }
}
