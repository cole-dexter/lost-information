/** Recompute the published table using the same encoders, bytes and predictors as the museum. */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { HEADER } from '../src/codec/arithmetic.ts'
import { initJpeg, jpegEncoder } from '../src/codec/jpeg.ts'
import { codeMessage, NOISE_SEED, PASSAGE, scramble } from '../src/codec/language.ts'
import {
  type Bytes,
  fromImageData,
  lossless,
  measure,
  packSeed,
  type Raster,
} from '../src/codec/pixels.ts'
import { predictor } from '../src/codec/predictor.ts'
import { parseCollection } from '../src/collection.ts'

const file = (name: string) => readFileSync(`public/collection/${name}`)
const images = parseCollection(JSON.parse(file('images.json').toString()))
const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
const round = (n: number) => Number(n.toFixed(8))
function raster(name: string) {
  const { data, width, height } = PNG.sync.read(file(name))
  return fromImageData({ data: new Uint8ClampedArray(data), width, height, colorSpace: 'srgb' })
}
function errors(a: Raster, b: Raster) {
  const { changed, mae, psnr } = measure(a, b)
  return { changed, mae: round(mae), psnr: psnr === null ? null : round(psnr) }
}
const source = raster(images.source.file)
const pixels = source.width * source.height
function row(wire: Bytes, decoded: Raster) {
  return {
    packetBytes: wire.length,
    packetSha256: digest(wire),
    bpp: round((8 * wire.length) / pixels),
    ...errors(source, decoded),
    rgbSha256: digest(decoded.rgb),
  }
}
const gzip = lossless(source)
const wasm = (name: string) =>
  new Uint8Array(readFileSync(`node_modules/@jsquash/jpeg/codec/${name}/mozjpeg_${name}.wasm`))
await initJpeg(wasm('enc'), wasm('dec'))
const jpeg = jpegEncoder(source)
const conventional = []
for (const setting of [
  ...[1, 8, 95, 100].map((quality) => ({ quality })),
  ...[
    1000,
    ...images.learned.levels.map((level) => level.wire.bytes),
    images.diffusion.condition.bytes + 4,
  ].map((target) => ({ target })),
]) {
  const { quality, wire, decoded } = await jpeg(setting)
  conventional.push({ ...setting, quality, ...row(wire, decoded) })
}
const levels = images.learned.levels.map((l) => ({
  level: l.quality,
  ...row(file(l.wire.file), raster(l.output.file)),
}))
const thumb = file(images.diffusion.condition.file)
const samples = images.diffusion.samples.map((s) => ({ ...s, decoded: raster(s.output.file) }))
const draws = samples.map(({ seed, decoded }) => ({ seed, ...row(packSeed(thumb, seed), decoded) }))
const comparisons = samples.flatMap(({ seed, decoded }, i) =>
  samples.slice(i + 1).map((other) => ({
    seeds: [seed, other.seed],
    ...errors(decoded, other.decoded),
  })),
)

const model = file('predictor.bin')
const predict = predictor(model)
const messages = [PASSAGE, scramble(PASSAGE.length)].map((message, i) => {
  const result = codeMessage(message, predict)
  return {
    preset: i === 0 ? 'Passage' : 'Noise',
    seed: i === 1 ? NOISE_SEED : undefined,
    inputBytes: result.input.length,
    inputSha256: digest(result.input),
    idealBits: round(result.ideal),
    arithmeticBits: result.bits,
    headerBytes: HEADER,
    paddingBits: 8 * (result.wire.length - HEADER) - result.bits,
    packetBytes: result.wire.length,
    packetSha256: digest(result.wire),
    gzipBytes: result.gz.length,
  }
})
const report = {
  reference: {
    width: source.width,
    height: source.height,
    rawRgbBytes: source.rgb.length,
    rgbSha256: digest(source.rgb),
  },
  units:
    'Packet bytes include framing. PSNR is in dB, null denotes +infinity. MAE measures RGB8 channel values.',
  gzip: row(gzip.wire, gzip.decoded),
  jpeg: conventional,
  learned: levels,
  conditionalGeneration: draws,
  withinCondition: comparisons,
  language: { modelBytes: model.length, modelSha256: digest(model), messages },
}
writeFileSync('docs/measurements.json', `${JSON.stringify(report, null, 2)}\n`)
console.log('Wrote docs/measurements.json')
