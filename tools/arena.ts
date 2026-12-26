/** Rebuild all three matched pairs with a fixed 4:2:0 JPEG configuration. */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import decode from '@jsquash/jpeg/decode.js'
import encode from '@jsquash/jpeg/encode.js'
import { PNG } from 'pngjs'
import { imageScore, jpegFraming, matched } from '../src/arena/metrics.ts'
import { initJpeg } from '../src/codec/jpeg.ts'
import { fromImageData, lossless, rgba } from '../src/codec/pixels.ts'
import { parseCollection } from '../src/collection.ts'

const out = process.argv[2] ?? 'public/arena'
mkdirSync(out, { recursive: true })
const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
const file = (name: string) => readFileSync(`public/collection/${name}`)
const image = (name: string) => {
  const { width, height, data } = PNG.sync.read(file(name))
  return fromImageData({ width, height, data: new Uint8ClampedArray(data), colorSpace: 'srgb' })
}
const images = parseCollection(JSON.parse(file('images.json').toString()))
const source = image('reference.png')
const wasm = (name: string) =>
  new Uint8Array(readFileSync(`node_modules/@jsquash/jpeg/codec/${name}/mozjpeg_${name}.wasm`))
await initJpeg(wasm('enc'), wasm('dec'))
const gzip = lossless(source)
const pairs = []
const input = {
  width: source.width,
  height: source.height,
  data: rgba(source),
  colorSpace: 'srgb',
} as ImageData
for (const [i, level] of images.learned.levels.entries()) {
  const quality = [9, 29, 82][i]
  const wire = new Uint8Array(
    await encode(input, { quality, auto_subsample: false, chroma_subsample: 2 }),
  )
  const decoded = fromImageData(await decode(wire.buffer))
  if (!matched(wire.length, level.wire.bytes)) throw new Error('Unmatched pair')
  const name = `q${quality}.jpg`
  writeFileSync(`${out}/${name}`, wire)
  const pair = {
    quality,
    level: level.quality,
    jpeg: {
      file: name,
      bytes: wire.length,
      sha256: hash(wire),
      rgbSha256: hash(decoded.rgb),
      framing: jpegFraming(wire),
      score: imageScore(source, decoded),
    },
    learned: imageScore(source, image(level.output.file)),
  }
  console.log(quality, wire.length, level.wire.bytes, pair.jpeg.score.ssim, pair.learned.ssim)
  pairs.push(pair)
}
const index = {
  version: 1,
  source: hash(source.rgb),
  gzip: { bytes: gzip.wire.length, sha256: hash(gzip.wire) },
  pairs,
}
writeFileSync(`${out}/images.json`, `${JSON.stringify(index, null, 2)}\n`)
