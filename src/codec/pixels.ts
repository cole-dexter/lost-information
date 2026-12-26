import { gunzipSync, gzipSync } from 'fflate'

export type Bytes = Uint8Array<ArrayBuffer>
export type Raster = { width: number; height: number; rgb: Bytes }
export type Metrics = { changed: number; mae: number; psnr: number | null }
export type Result = { decoded: Raster; wire: Bytes; metrics: Metrics; quality?: number }

export const MAX_SIDE = 768

export function raster(width: number, height: number, rgb: Bytes): Raster {
  if (
    ![width, height].every((size) => Number.isInteger(size) && size > 0 && size <= MAX_SIDE) ||
    width * height * 3 !== rgb.length
  )
    throw new Error('Invalid RGB raster')
  return { width, height, rgb }
}

export function fromImageData(image: ImageData): Raster {
  const { width, height, data } = image
  const rgb = new Uint8Array(width * height * 3)
  for (let i = 0, j = 0; i < data.length; i += 4) {
    rgb[j++] = data[i]
    rgb[j++] = data[i + 1]
    rgb[j++] = data[i + 2]
  }
  return raster(width, height, rgb)
}

export function rgba({ rgb }: Raster): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray((rgb.length / 3) * 4)
  for (let i = 0, j = 0; i < rgb.length; i += 3) {
    data[j++] = rgb[i]
    data[j++] = rgb[i + 1]
    data[j++] = rgb[i + 2]
    data[j++] = 255
  }
  return data
}

function sameSize(a: Raster, b: Raster) {
  if (a.width !== b.width || a.height !== b.height)
    throw new Error('Both images must be the same size')
}

/** Sum over individual code values in RGB8. A changed pixel has any unequal channel. */
export function measure(a: Raster, b: Raster): Metrics {
  sameSize(a, b)
  let absolute = 0,
    squared = 0,
    changed = 0
  for (let i = 0; i < a.rgb.length; i += 3) {
    let delta = 0
    for (let c = i; c < i + 3; c++) {
      const d = Math.abs(a.rgb[c] - b.rgb[c])
      delta += d
      squared += d * d
    }
    absolute += delta
    if (delta > 0) changed++
  }
  return {
    changed,
    mae: absolute / a.rgb.length,
    psnr: squared === 0 ? null : 10 * Math.log10((255 * 255 * a.rgb.length) / squared),
  }
}

export function difference(a: Raster, b: Raster, gain: number): Raster {
  sameSize(a, b)
  if (!Number.isFinite(gain) || gain <= 0) throw new Error('Invalid gain')
  const rgb = new Uint8Array(a.rgb.length)
  for (let i = 0; i < rgb.length; i++)
    rgb[i] = Math.min(255, Math.round(Math.abs(a.rgb[i] - b.rgb[i]) * gain))
  return raster(a.width, a.height, rgb)
}

/** The gzip member includes the dimensions as two big-endian uint16, then packed RGB. */
export function lossless(source: Raster): Result {
  const packet = new Uint8Array(source.rgb.length + 4)
  const header = new DataView(packet.buffer)
  header.setUint16(0, source.width)
  header.setUint16(2, source.height)
  packet.set(source.rgb, 4)
  const wire = new Uint8Array(gzipSync(packet, { level: 6, mtime: 0 }))
  const unpacked = new Uint8Array(gunzipSync(wire))
  const meta = new DataView(unpacked.buffer)
  const decoded = raster(meta.getUint16(0), meta.getUint16(2), unpacked.slice(4))
  const metrics = measure(source, decoded)
  if (metrics.changed !== 0) throw new Error('The decoded copy differs from the source')
  return { wire, decoded, metrics }
}

export function fractionBytes(bytes: number, raw: number) {
  if (!Number.isFinite(bytes) || !Number.isFinite(raw) || bytes < 0 || raw <= 0)
    throw new Error('Invalid byte counts')
  return Math.min(1, bytes / raw)
}

export function readMif(packet: Bytes, quality: number, width: number, height: number) {
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength)
  if (
    packet.length < 17 ||
    view.getUint32(0) !== 0x4d494631 ||
    view.getUint8(4) !== quality ||
    view.getUint16(5) !== width ||
    view.getUint16(7) !== height ||
    (packet.length - 9) % 4 !== 0
  )
    throw new Error('Invalid MIF1 stream')
  return packet.subarray(9)
}

export function packSeed(condition: Bytes, seed: number): Bytes {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Invalid seed')
  const bytes = new Uint8Array(condition.length + 4)
  new DataView(bytes.buffer).setUint32(0, seed)
  bytes.set(condition, 4)
  return bytes
}
