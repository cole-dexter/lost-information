import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { PNG } from 'pngjs'
import { inspectPhoto, MAX_FILE } from '../src/codec/import.ts'
import { closestQuality, initJpeg, jpegEncoder } from '../src/codec/jpeg.ts'
import {
  difference,
  fractionBytes,
  fromImageData,
  lossless,
  measure,
  raster,
  readMif,
  rgba,
} from '../src/codec/pixels.ts'
import { coreRadius, random } from '../src/scene/plate.ts'
import { adaptiveQuality } from '../src/scene/quality.ts'

test('scene budget responds to sustained load, keeps a full paused view and can recover', () => {
  const quality = adaptiveQuality()
  const full = quality.current(true)
  quality.observe(130)
  for (let i = 0; i < 8; i++) quality.observe(33)
  assert.equal(quality.current(true), full)
  for (let i = 0; i < 20; i++) quality.observe(130)
  const low = quality.current(true)
  assert.ok(low.points < full.points && low.points > 0)
  assert.ok(low.pixels < full.pixels && low.pixels > 0)
  assert.equal(quality.current(false), full)
  for (let i = 0; i < 149; i++) quality.observe(33)
  assert.equal(quality.current(true), low)
  for (let i = 0; i < 350; i++) quality.observe(33)
  assert.equal(quality.current(true), full)
})

function photo() {
  const png = PNG.sync.read(readFileSync('public/collection/reference.png'))
  return fromImageData({
    data: new Uint8ClampedArray(png.data),
    width: png.width,
    height: png.height,
    colorSpace: 'srgb',
  })
}
test('gzip over packed dimensions and RGB decodes independently, matches exact byte count', () => {
  const source = photo()
  const { decoded, wire, metrics } = lossless(source)
  assert.equal(source.rgb.length, 768 * 576 * 3)
  assert.equal(wire.length, 1066779)
  assert.deepEqual(source, decoded)
  const plain = gunzipSync(wire)
  assert.equal(plain.readUInt16BE(0), 768)
  assert.equal(plain.readUInt16BE(2), 576)
  assert.ok(plain.subarray(4).equals(source.rgb))
  assert.deepEqual(metrics, { mae: 0, psnr: null, changed: 0 })
})
test('no promise of savings for incompressible bytes', () => {
  const rng = random(43)
  const source = raster(
    128,
    128,
    Uint8Array.from({ length: 128 * 128 * 3 }, () => Math.floor(256 * rng())),
  )
  const { wire, decoded } = lossless(source)
  assert.ok(wire.length > source.rgb.length)
  assert.deepEqual(decoded, source)
  assert.equal(fractionBytes(wire.length, source.rgb.length), 1)
  assert.throws(() => fractionBytes(0, 0))
})
test('MAE, changed pixel count, PSNR and clipped absolute difference', () => {
  const first = raster(2, 1, new Uint8Array([12, 75, 255, 19, 36, 1]))
  const second = raster(2, 1, new Uint8Array([10, 79, 123, 19, 36, 1]))
  const { mae, psnr, changed } = measure(first, second)
  assert.equal(mae, 23)
  assert.equal(changed, 1)
  assert.equal(psnr, 10 * Math.log10(255 ** 2 / ((4 + 16 + 132 ** 2) / 6)))
  assert.deepEqual([...difference(first, second, 6).rgb], [12, 24, 255, 0, 0, 0])
  assert.deepEqual([...rgba(first)], [12, 75, 255, 255, 19, 36, 1, 255])
  assert.throws(() => raster(0, 0, new Uint8Array()))
  assert.throws(() => raster(1, 1, new Uint8Array(4)))
  assert.throws(() => measure(first, raster(1, 2, second.rgb)))
  assert.throws(() => difference(first, second, NaN))
})
test('MozJPEG runs real WASM at two settings and selects a measured near-budget packet', async () => {
  const source = photo()
  const run = jpegEncoder(source)
  await assert.rejects(run({ quality: 60 }), /requires WebAssembly/)
  const wasm = (target: string) =>
    new Uint8Array(
      readFileSync(`node_modules/@jsquash/jpeg/codec/${target}/mozjpeg_${target}.wasm`),
    )
  await initJpeg(wasm('enc'), wasm('dec'))
  const low = await run({ quality: 8 })
  const high = await run({ quality: 95 })
  assert.equal(low.wire.length, 6110)
  assert.equal(high.wire.length, 190218)
  assert.equal(low.metrics.changed > 0, true)
  assert.ok(low.metrics.mae > high.metrics.mae)
  assert.deepEqual([...low.wire.slice(0, 2)], [255, 216])
  assert.deepEqual([...low.wire.slice(-2)], [255, 217])
  assert.deepEqual(inspectPhoto(high.wire), { type: 'image/jpeg', width: 768, height: 576 })
  const target = await run({ target: 18961 })
  assert.equal(target.quality, 29)
  assert.equal(target.wire.length, 18692)
  assert.deepEqual((await run({ quality: 29 })).wire, target.wire)
  await assert.rejects(run({ quality: 0 }))
  await assert.rejects(run({ quality: 101 }))
  await assert.rejects(run({ target: 0 }))
})
test('targets outside the achievable curve stay at the closest tested end', async () => {
  const linear = async (q: number) => q * 50 + 100
  assert.equal(await closestQuality(1, linear), 1)
  assert.equal(await closestQuality(1000000, linear), 100)
  assert.equal(await closestQuality(2162, linear), 41)
})
test('photo limits and file signatures are checked before decoding', () => {
  const png = readFileSync('public/collection/reference.png')
  assert.equal(inspectPhoto(png).width, 768)
  const original = readFileSync('assets/original/morpho.jpg')
  assert.deepEqual(inspectPhoto(original), { type: 'image/jpeg', width: 2800, height: 2100 })
  assert.throws(() => inspectPhoto(new Uint8Array(MAX_FILE + 1)), /12 MiB/)
  assert.throws(() => inspectPhoto(new TextEncoder().encode('<svg />')), /JPEG or PNG/)
  assert.throws(() => inspectPhoto(new Uint8Array([255, 216, 255, 255, 255])))
  assert.throws(() => inspectPhoto(new Uint8Array([255, 216, 255, 192, 0, 0])))
  assert.throws(() => inspectPhoto(original.subarray(0, 12)))
  png.writeUInt32BE(8193, 16)
  assert.throws(() => inspectPhoto(png), /20 megapixels/)
  png.writeUInt32BE(5100, 16)
  png.writeUInt32BE(4200, 20)
  assert.throws(() => inspectPhoto(png), /20 megapixels/)
  assert.throws(() => readMif(new Uint8Array(4), 1, 768, 576))
})

test('both rendering paths use the same bounded radius for each measured budget', () => {
  const raw = 768 * 576 * 3
  const sizes = [0, 6110, 18961, 51199, 1066779, raw]
  const radii = sizes.map((n) => coreRadius(fractionBytes(n, raw)))
  assert.ok(radii.every((r, i) => r > 0 && (i === 0 || r > radii[i - 1])))
  assert.equal(radii.at(-1), coreRadius(fractionBytes(raw + 100, raw)))
})
