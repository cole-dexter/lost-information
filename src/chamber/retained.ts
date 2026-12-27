import { type Bytes, type Raster, raster } from '../codec/pixels.ts'

// Separable Keys cubic with a = -1/2. Match Pillow 13 RGB8 rounding so the
// browser can independently verify every retained grid and every model condition.
const Q = 2 ** 22
function cubic(x: number) {
  const t = Math.abs(x)
  if (t < 1) return 1 + t * t * (1.5 * t - 2.5)
  if (t < 2) return -0.5 * (t - 1) * (t - 2) ** 2
  return 0
}
function weights(source: number, destination: number) {
  const spacing = source / destination
  const scale = Math.max(1, spacing)
  return Array.from({ length: destination }, (_, i) => {
    const center = (i + 0.5) * spacing - 0.5
    const left = Math.max(0, Math.ceil(center - 2 * scale))
    const right = Math.min(source - 1, Math.floor(center + 2 * scale))
    const values = Array.from({ length: right - left + 1 }, (_, j) =>
      cubic((j + left - center) / scale),
    )
    const sum = values.reduce((a, b) => a + b, 0)
    return { left, coeff: values.map((w) => Math.sign(w) * Math.round((Math.abs(w) * Q) / sum)) }
  })
}

// Filter one dimension and transpose. After two passes channel order is RGB again.
function pass(data: Bytes, w: number, h: number, dest: number) {
  const taps = weights(w, dest)
  const result = new Uint8Array(h * dest * 3)
  for (let i = 0; i < h; i++)
    for (const [j, { left, coeff }] of taps.entries()) {
      const base = 3 * (i * w + left)
      for (let c = 0; c < 3; c++) {
        let n = Q / 2
        for (let k = 0; k < coeff.length; k++) n += coeff[k] * data[base + 3 * k + c]
        result[3 * (j * h + i) + c] = Math.max(0, Math.min(255, Math.floor(n / Q)))
      }
    }
  return result
}
export function resize(frame: Raster, width: number) {
  if (frame.width * 3 !== frame.height * 4 || ![192, 96, 48].includes(width))
    throw new Error('Unknown sampling grid')
  if (width === frame.width) return frame
  const height = (width * 3) / 4
  const step = pass(frame.rgb, frame.width, frame.height, width)
  return raster(width, height, pass(step, frame.height, width, height))
}
export const grids = [192, 96, 48] as const
export function retained(frame: Raster, width: number) {
  if (![768, 192].includes(frame.width) || !grids.some((v) => v === width))
    throw new Error('Unexpected reference or stage')
  let thumbnail = frame
  for (const w of grids) {
    thumbnail = resize(thumbnail, w)
    if (w === width) break
  }
  return thumbnail
}
