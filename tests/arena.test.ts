import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import decode from '@jsquash/jpeg/decode.js'
import { PNG } from 'pngjs'
import images from '../public/arena/images.json' with { type: 'json' }
import base from '../public/collection/images.json' with { type: 'json' }
import sound from '../public/sound/audio.json' with { type: 'json' }
import { analyze, packetHeader, pcm, scores } from '../src/arena/audio.ts'
import {
  amortized,
  frontier,
  imageScore,
  jpegFraming,
  matched,
  similarity,
  smallerBatch,
} from '../src/arena/metrics.ts'
import { AUDIO_SHA, IMAGE_SHA, parseAudio, parseImages } from '../src/arena/records.ts'
import { initJpeg } from '../src/codec/jpeg.ts'
import { fromImageData, lossless, raster } from '../src/codec/pixels.ts'
import { parseCollection } from '../src/collection.ts'
import { type Asset, checked } from '../src/wings/files.ts'
import { COLLECTION_SHA } from '../src/wings/schema.ts'

const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
test('a decoder can only pay for itself after a strict saving, including ties', () => {
  assert.deepEqual(smallerBatch(6433, 6078540, 6745), { saving: 312, firstSmallerAt: 19483 })
  assert.deepEqual(smallerBatch(18961, 6172236, 18692), { saving: -269, firstSmallerAt: null })
  assert.deepEqual(smallerBatch(2276, 38100440, 2302), { saving: 26, firstSmallerAt: 1465402 })
  assert.deepEqual(smallerBatch(12, 18, 15), { saving: 3, firstSmallerAt: 7 })
  assert.deepEqual(smallerBatch(12, 18, 12), { saving: 0, firstSmallerAt: null })
  assert.deepEqual(smallerBatch(12, 0, 20), { saving: 8, firstSmallerAt: 1 })
  assert.throws(() => smallerBatch(12, 4, -2))
})
const file = (folder: string, entry: Asset) => {
  const data = readFileSync(`public/${folder}/${entry.file}`)
  assert.equal(data.length, entry.bytes)
  assert.equal(digest(data), entry.sha256)
  return data
}
const collection = parseCollection(base)
const image = (entry: Asset) => {
  const { width, height, data } = PNG.sync.read(file('collection', entry))
  return fromImageData({ width, height, data: new Uint8ClampedArray(data), colorSpace: 'srgb' })
}

test('only complete, pinned sets of achieved rates qualify as pairs', async () => {
  for (const [path, sha] of [
    ['arena/images', IMAGE_SHA],
    ['collection/images', COLLECTION_SHA],
    ['sound/audio', AUDIO_SHA],
  ])
    assert.equal(digest(readFileSync(`public/${path}.json`)), sha)
  const baseImages = structuredClone(images)
  baseImages.pairs[1].jpeg.bytes *= 2
  assert.throws(() => parseImages(baseImages, collection))
  assert.throws(() => parseImages({ ...images, extra: true }, collection))
  const audio = structuredClone(sound)
  audio.codecs[2].framing--
  assert.throws(() => parseAudio(audio))
  assert.throws(() => parseAudio({ ...sound, codecs: sound.codecs.slice(1) }))
  audio.codecs[2].framing++
  audio.codecs[5].packet.bytes += 500
  assert.throws(() => parseAudio(audio))
  await assert.rejects(checked('sound', '../bad.png', AUDIO_SHA), /Invalid/)
  await assert.rejects(checked('mind', 'message.bin', 'wrong'), /Invalid/)
})

test('byte counts, scan payload, decoded RGB, luma structure and distortion for all matched images', async () => {
  const wasm = (name: string) =>
    new Uint8Array(readFileSync(`node_modules/@jsquash/jpeg/codec/${name}/mozjpeg_${name}.wasm`))
  await initJpeg(wasm('enc'), wasm('dec'))
  const reference = image(collection.source)
  const data = parseImages(images, collection)
  const exact = lossless(reference)
  assert.equal(exact.metrics.changed, 0)
  assert.equal(exact.wire.length, data.gzip.bytes)
  assert.equal(digest(exact.wire), data.gzip.sha256)
  assert.equal(similarity(reference, reference), 1)
  assert.throws(() => similarity(reference, raster(1, 1, new Uint8Array(3))))
  for (const { jpeg, model, learned } of data.pairs) {
    const packet = file('arena', jpeg)
    assert.equal(jpegFraming(packet), jpeg.framing)
    assert.throws(() => jpegFraming(packet.subarray(0, -1)))
    assert.throws(() => jpegFraming(packet.subarray(1)))
    const decoded = fromImageData(await decode(Uint8Array.from(packet).buffer))
    assert.equal(digest(decoded.rgb), jpeg.rgbSha256)
    assert.deepEqual(imageScore(reference, decoded), jpeg.score)
    assert.deepEqual(imageScore(reference, image(model.output)), learned)
    assert.ok(matched(packet.length, file('collection', model.wire).length))
  }
})

test('every playback WAV reproduces NumPy scores and compressed framing, including non-byte-aligned EnCodec codes', () => {
  const audio = parseAudio(sound)
  const source = file('sound', audio.source),
    ref = analyze(source)
  assert.deepEqual(scores(ref, ref), { mae: 0, snr: null, lsd: 0, exact: true })
  assert.throws(() => pcm(source.subarray(1)))
  const corrupt = Buffer.from(source)
  corrupt[24] = 1
  assert.throws(() => pcm(corrupt))
  assert.equal(packetHeader(file('sound', audio.lossless.packet), 'flac'), audio.lossless.framing)
  assert.throws(() => packetHeader(source, 'flac'))
  for (const item of audio.codecs) {
    const encoded = file('sound', item.packet)
    assert.equal(packetHeader(encoded, item.id, item.pair), item.framing)
    assert.throws(() => packetHeader(encoded.subarray(0, -1), item.id, item.pair))
    const edited = Buffer.from(encoded)
    edited[0] = 0
    assert.throws(() => packetHeader(edited, item.id, item.pair))
    if (item.id === 'encodec') {
      const last = Buffer.from(encoded)
      last[last.length - 1] |= 1
      assert.throws(() => packetHeader(last, item.id, item.pair))
      assert.throws(() => packetHeader(encoded, item.id, 11))
      const invalidScale = Buffer.from(encoded)
      invalidScale.writeFloatBE(NaN, 14)
      assert.throws(() => packetHeader(invalidScale, item.id, item.pair))
    }
    const measured = scores(ref, analyze(file('sound', item.output)))
    assert.equal(measured.exact, item.metrics.exact)
    assert.equal(measured.mae, item.metrics.mae)
    assert.ok(Math.abs((measured.snr ?? 0) - item.metrics.snr) < 1e-7)
    assert.ok(Math.abs(measured.lsd - item.metrics.lsd) < 1e-7)
  }
})

test('Pareto dominance changes when the receiver has to acquire a decoder', () => {
  const points = [
    [15, 3, 0],
    [10, 2, 500],
    [30, 0, 0],
    [20, 3, 0],
    [15, 3, 0],
  ]
  const curve = (n: number) =>
    frontier(
      points,
      (a) => amortized(a[0], a[2], n),
      (a) => a[1],
    )
  assert.deepEqual(curve(1), [points[0], points[4], points[2]])
  assert.deepEqual(curve(100), [points[1], points[2]])
  assert.deepEqual(
    frontier(
      [],
      () => 0,
      () => 0,
    ),
    [],
  )
  assert.throws(() => amortized(4, 9, 0))
  assert.equal(amortized(3, 1, 5), 3.2)
  assert.ok(matched(105, 100) && matched(95, 100) && !matched(106, 100) && !matched(94, 100))
  assert.ok(!matched(0, 0))
})
