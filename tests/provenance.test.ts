import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { PNG } from 'pngjs'
import { fromImageData, measure, packSeed, type Raster, readMif } from '../src/codec/pixels.ts'
import {
  type Collection,
  type ImageFile,
  loadReconstruction,
  parseCollection,
  type RecordFile,
} from '../src/collection.ts'
import { COLLECTION_SHA, JPEG_SHA, LANGUAGE_SHA, publicFile } from '../src/integrity.ts'

const dir = 'public/collection/'
const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
test('both original records and JPEG binaries are pinned before use', async () => {
  assert.equal(sha(readFileSync(`${dir}images.json`)), COLLECTION_SHA)
  assert.equal(sha(readFileSync(`${dir}language.json`)), LANGUAGE_SHA)
  for (const [part, digest] of Object.entries(JPEG_SHA)) {
    const file = readFileSync(`node_modules/@jsquash/jpeg/codec/${part}/mozjpeg_${part}.wasm`)
    assert.equal(sha(file), digest)
  }
  const original = globalThis.fetch
  try {
    const data = 'collection'
    const expected = sha(Buffer.from(data))
    globalThis.fetch = async (input, init) => {
      assert.equal(input, '/test')
      assert.equal(init?.mode, 'same-origin')
      assert.equal(init?.credentials, 'omit')
      assert.equal(init?.redirect, 'error')
      return new Response(data)
    }
    assert.equal(new TextDecoder().decode(await publicFile('/test', expected)), data)
    await assert.rejects(publicFile('/test', '0'.repeat(64)), /integrity/)
    await assert.rejects(publicFile('/test', expected, 9), /integrity/)
  } finally {
    globalThis.fetch = original
  }
})
const read = (record: RecordFile) => {
  const bytes = new Uint8Array(readFileSync(dir + record.file))
  assert.equal(record.bytes, bytes.length, record.file)
  assert.equal(record.sha256, sha(bytes), record.file)
  return bytes
}
const data = parseCollection(JSON.parse(readFileSync(`${dir}images.json`, 'utf8')))
const image = (record: ImageFile, w = 768, h = 576) => {
  const result = PNG.sync.read(Buffer.from(read(record)), { checkCRC: true })
  assert.equal(result.width, w)
  assert.equal(result.height, h)
  assert.equal(result.depth, 8)
  assert.equal(result.colorType, 2)
  const decoded = fromImageData({
    data: new Uint8ClampedArray(result.data),
    colorSpace: 'srgb',
    width: w,
    height: h,
  })
  assert.equal(sha(decoded.rgb), record.rgbSha256)
  return decoded
}

const reference = image(data.source)
function checkMetrics(
  candidate: Raster,
  expected: Collection['diffusion']['samples'][number]['metrics'],
) {
  const actual = measure(reference, candidate)
  assert.equal(actual.changed, expected.changed)
  assert.equal(actual.mae, expected.mae)
  assert.ok(actual.psnr !== null && Math.abs(actual.psnr - expected.psnr) < 1e-10)
}

test('the listed photograph, dependencies and output files match the published collection', () => {
  const original = readFileSync(`assets/original/${data.original.file}`)
  assert.equal(sha(original), data.original.sha256)
  assert.equal(original.length, data.original.bytes)
  const generator = readFileSync('tools/models.py', 'utf8')
  for (const entry of [
    ...data.learned.levels.map((l) => l.checkpoint),
    ...Object.values(data.diffusion.files),
  ]) {
    assert.ok(generator.includes(entry.sha256))
  }
  assert.ok(generator.includes(data.diffusion.revision))
  const inventory = [
    data.source.file,
    data.diffusion.condition.file,
    ...data.learned.levels.flatMap((l) => [l.wire.file, l.output.file]),
    ...data.diffusion.samples.map((s) => s.output.file),
    'images.json',
    'language.json',
    'predictor.bin',
  ]
  assert.deepEqual(readdirSync(dir).sort(), inventory.sort())
})

test('each learned stream has its own level header, entropy payload and measured decoded image', () => {
  const sizes = [6433, 18961, 62993]
  for (const [index, level] of data.learned.levels.entries()) {
    const packet = read(level.wire)
    const payload = readMif(packet, level.quality, data.width, data.height)
    assert.equal(payload.length, sizes[index] - 9)
    assert.equal(packet.length, sizes[index])
    assert.throws(() => readMif(packet, level.quality + 1, 768, 576))
    assert.throws(() => readMif(packet, level.quality, 576, 768))
    assert.throws(() => readMif(packet.slice(0, -1), level.quality, 768, 576))
    checkMetrics(image(level.output), level.metrics)
  }
})

test('seed packets have exactly the same PNG after the four-byte seed, outputs vary', () => {
  const { diffusion } = data
  image(diffusion.condition, 192, 144)
  const png = read(diffusion.condition)
  assert.equal(diffusion.weightsBytes, 337948474)
  const frames = diffusion.samples.map((sample) => {
    const packet = packSeed(png, sample.seed)
    assert.equal(packet.length, 51199)
    assert.equal(new DataView(packet.buffer).getUint32(0), sample.seed)
    assert.deepEqual(packet.subarray(4), png)
    const frame = image(sample.output)
    checkMetrics(frame, sample.metrics)
    return frame
  })
  for (let i = 0; i < frames.length; i++)
    assert.ok(measure(frames[i], frames[(i + 1) % 3]).changed > 0)
  for (const seed of [-1, 0x1_0000_0000, 0.5, NaN]) assert.throws(() => packSeed(png, seed))
})

test('rejects bad manifests before following any paths or selecting a result', async () => {
  const cases: ((m: Collection) => void)[] = [
    (m) => {
      m.source.file = '../reference.png'
    },
    (m) => {
      m.original.sha256 = '0'.repeat(64)
    },
    (m) => {
      m.learned.levels[0].wire.bytes = 9
    },
    (m) => {
      m.learned.levels[2].quality = 1
    },
    (m) => {
      m.learned.levels[1].decoderTensorBytes = 100000000
    },
    (m) => {
      m.diffusion.samples.push(m.diffusion.samples[0])
    },
    (m) => {
      m.diffusion.samples.pop()
    },
    (m) => {
      m.diffusion.samples[2].seed = 17
    },
    (m) => {
      m.diffusion.samples[1].output.rgbSha256 = m.diffusion.samples[0].output.rgbSha256
    },
    (m) => {
      m.diffusion.samples[0].metrics.mae = Infinity
    },
    (m) => {
      m.diffusion.condition.file = 'https://invalid.invalid/a'
    },
    (m) => {
      m.diffusion.weightsBytes++
    },
    (m) => {
      Object.assign(m.diffusion.files, { 'unaccounted.bin': m.diffusion.files['model_index.json'] })
    },
    (m) => {
      m.diffusion.files['model_index.json'].sha256 = 'wrong'
    },
  ]
  for (const edit of cases) {
    const bad = structuredClone(data)
    edit(bad)
    assert.throws(() => parseCollection(bad), edit.toString())
  }
  for (const input of [null, {}, [], { ...data, version: 2 }, { ...data, width: 640 }])
    assert.throws(() => parseCollection(input))
  for (const change of [
    { torch: 'unlisted' },
    { threads: 8 },
    { device: 'cuda' },
    { extra: 'ignored' },
  ])
    assert.throws(() => parseCollection({ ...data, runtime: { ...data.runtime, ...change } }))
  for (const index of [-1, 0.5, 3, 777])
    await assert.rejects(
      loadReconstruction(data, reference, 'generative', index),
      /Unknown reconstruction/,
    )
})
