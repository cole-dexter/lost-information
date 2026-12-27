import { type Bytes, measure, type Raster } from '../codec/pixels.ts'

/** Mean SSIM on nonoverlapping 8×8 luma blocks. Population moments, no border padding. */
export function similarity(a: Raster, b: Raster) {
  if (a.width !== b.width || a.height !== b.height || a.width % 8 || a.height % 8)
    throw new Error('SSIM needs a pair of complete 8×8 grids.')
  const luma = (p: Bytes, i: number) => 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]
  const c1 = (0.01 * 255) ** 2,
    c2 = (0.03 * 255) ** 2
  let total = 0
  for (let y = 0; y < a.height; y += 8)
    for (let x = 0; x < a.width; x += 8) {
      let s = 0,
        t = 0,
        ss = 0,
        tt = 0,
        st = 0
      for (let j = 0; j < 8; j++)
        for (let k = 0; k < 8; k++) {
          const index = ((y + j) * a.width + x + k) * 3
          const u = luma(a.rgb, index),
            v = luma(b.rgb, index)
          s += u
          t += v
          ss += u * u
          tt += v * v
          st += u * v
        }
      s /= 64
      t /= 64
      const covariance = st / 64 - s * t
      const variance = ss / 64 - s * s + tt / 64 - t * t
      total += ((2 * s * t + c1) * (2 * covariance + c2)) / ((s * s + t * t + c1) * (variance + c2))
    }
  return Math.min(1, (64 * total) / (a.width * a.height))
}

export function imageScore(reference: Raster, output: Raster) {
  return { ...measure(reference, output), ssim: similarity(reference, output) }
}

// Count structural markers, their lengths and contents. Stuffing inside each entropy
// segment stays with its scan. This parser accepts our complete progressive fixtures.
export function jpegFraming(data: Bytes) {
  let pos = 0,
    scanBytes = 0,
    scans = 0
  if (data[0] !== 255 || data[1] !== 216) throw new Error('Missing JPEG header')
  pos = 2
  while (pos < data.length) {
    if (data[pos++] !== 255) throw new Error('Expected JPEG marker')
    const marker = data[pos++]
    if (marker === 217 && pos === data.length && scans) return data.length - scanBytes
    const length = 256 * data[pos] + data[pos + 1]
    if (!Number.isInteger(length) || length < 2 || pos + length > data.length)
      throw new Error('Invalid JPEG segment')
    pos += length
    if (marker !== 218) continue
    scans++
    const from = pos
    while (pos < data.length) {
      if (data[pos] !== 255) {
        pos++
        continue
      }
      if (data[pos + 1] === 0) {
        pos += 2
        continue
      }
      break
    }
    scanBytes += pos - from
  }
  throw new Error('Incomplete JPEG')
}

export function amortized(packet: number, shared: number, count: number) {
  if (
    !Number.isSafeInteger(packet) ||
    packet < 1 ||
    !Number.isSafeInteger(shared) ||
    shared < 0 ||
    !Number.isSafeInteger(count) ||
    count < 1
  )
    throw new Error('Invalid byte budget')
  return packet + shared / count
}

/** Smallest positive integer n such that n × packet + shared < n × baseline.
 * Ties save no bytes. A nonpositive packet saving can never pay for a model. */
export function smallerBatch(packet: number, shared: number, baseline: number) {
  amortized(packet, shared, 1)
  amortized(baseline, 0, 1)
  const saving = baseline - packet
  return { saving, firstSmallerAt: saving > 0 ? Math.floor(shared / saving) + 1 : null }
}

export const TOLERANCE = 0.05
export function matched(actual: number, reference: number) {
  return actual > 0 && reference > 0 && Math.abs(actual - reference) <= TOLERANCE * reference
}

// Frontier within a discrete set, with both axes minimized. Equal points coexist.
export function frontier<T>(rows: T[], rate: (x: T) => number, error: (x: T) => number) {
  return rows
    .filter(
      (a) =>
        !rows.some(
          (b) =>
            rate(b) <= rate(a) &&
            error(b) <= error(a) &&
            (rate(b) < rate(a) || error(b) < error(a)),
        ),
    )
    .sort((a, b) => rate(a) - rate(b))
}
