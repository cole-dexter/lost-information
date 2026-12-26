import { fromImageData, MAX_SIDE, type Raster } from './pixels.ts'

export const MAX_FILE = 12 * 1024 * 1024
const MAX_PIXELS = 20_000_000
const invalid = 'Choose a valid JPEG or PNG image.'

/** Read dimensions before allocating the decoded image. Never trust the file's extension. */
export function inspectPhoto(data: Uint8Array) {
  if (!data.length || data.length > MAX_FILE) throw new Error('Choose a file of 12 MiB or less.')
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  function dimensions(type: string, width: number, height: number) {
    if (!width || !height) throw new Error(invalid)
    if (width * height > MAX_PIXELS || Math.max(width, height) > 8192)
      throw new Error('Choose a photo up to 20 megapixels and 8,192 pixels per side.')
    return { type, width, height }
  }
  if (
    data.length >= 33 &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(8) === 13 &&
    view.getUint32(12) === 0x49484452
  ) {
    return dimensions('image/png', view.getUint32(16), view.getUint32(20))
  }
  if (data[0] === 255 && data[1] === 216) {
    let i = 2
    while (i + 4 <= data.length && data[i] === 255) {
      while (data[i] === 255) i++
      const marker = data[i++]
      if (marker === 0xda || marker === 0xd9 || i + 2 > data.length) break
      const size = view.getUint16(i)
      if (size < 2 || i + size > data.length) break
      if (size >= 8 && [0xc0, 0xc1, 0xc2].includes(marker)) {
        return dimensions('image/jpeg', view.getUint16(i + 5), view.getUint16(i + 3))
      }
      i += size
    }
  }
  throw new Error(invalid)
}

export async function decodePhoto(blob: Blob): Promise<Raster> {
  const bmp = await createImageBitmap(blob)
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bmp.width * scale))
    canvas.height = Math.max(1, Math.round(bmp.height * scale))
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Image decoding is unavailable in this browser.')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    return fromImageData(ctx.getImageData(0, 0, canvas.width, canvas.height))
  } finally {
    bmp.close()
  }
}

export async function importPhoto(file: File) {
  if (file.size > MAX_FILE) throw new Error('Choose a file of 12 MiB or less.')
  const data = new Uint8Array(await file.arrayBuffer())
  const { type } = inspectPhoto(data)
  try {
    return await decodePhoto(new Blob([data], { type }))
  } catch {
    throw new Error('This photo could not be decoded. Try a different JPEG or PNG.')
  }
}
