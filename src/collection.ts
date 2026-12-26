import * as v from 'valibot'
import { decodePhoto } from './codec/import.ts'
import { type Bytes, measure, packSeed, type Raster, type Result, readMif } from './codec/pixels.ts'
import { MODEL_BYTES, predictor } from './codec/predictor.ts'

export const ORIGINAL = {
  file: 'morpho.jpg',
  bytes: 1_202_605,
  sha256: '2ee14584f2d071b19451d3d132ebf46678609f00cbf32787fe76adc186d061e4',
}
// Pin the first photograph separately. The foyer is independent of all model assets.
export const REFERENCE = {
  file: 'reference.png',
  bytes: 704682,
  sha256: '0e6fc124a234c2754d34c63dc7b715292fef3381e8f9947948251891feed2267',
  rgbSha256: '40cf5067ebd3b0648c73bb2bb8eb5876ca409ffa690a2b2385d71140cd0cbb63',
}
const hash = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/))
const size = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(512_000_000))
const digest = v.strictObject({ bytes: size, sha256: hash })
const file = v.strictObject({
  ...digest.entries,
  file: v.pipe(v.string(), v.regex(/^[a-zA-Z0-9][\w.-]+$/)),
})
const image = v.strictObject({ ...file.entries, rgbSha256: hash })
const metrics = v.strictObject({
  changed: v.pipe(size, v.maxValue(768 * 576)),
  mae: v.pipe(v.number(), v.minValue(0), v.maxValue(255)),
  psnr: v.pipe(v.number(), v.minValue(0), v.maxValue(120)),
})
const level = v.strictObject({
  quality: v.picklist([1, 4, 7]),
  checkpoint: file,
  decoderTensorBytes: size,
  wire: file,
  output: image,
  metrics,
})
const sample = v.strictObject({ seed: v.picklist([17, 83, 241]), output: image, metrics })
const collection = v.strictObject({
  version: v.literal(1),
  width: v.literal(768),
  height: v.literal(576),
  original: file,
  runtime: v.strictObject({
    device: v.literal('cpu'),
    dtype: v.literal('float32'),
    threads: v.literal(4),
    python: v.literal('3.12.14'),
    torch: v.literal('2.13.0+cpu'),
    numpy: v.literal('1.26.4'),
    pillow: v.literal('13.0.0'),
  }),
  source: image,
  learned: v.strictObject({
    model: v.literal('bmshj2018-factorized'),
    version: v.literal('1.2.8'),
    objective: v.literal('mse'),
    headerBytes: v.literal(9),
    levels: v.strictTuple([level, level, level]),
  }),
  diffusion: v.strictObject({
    model: v.literal('CompVis/ldm-super-resolution-4x-openimages'),
    revision: v.literal('0b55ddf931a8e3a1b426b3a50ddcf325ff84f668'),
    version: v.literal('0.43.0'),
    steps: v.literal(50),
    scheduler: v.literal('DDIM'),
    eta: v.literal(0),
    files: v.strictObject({
      'model_index.json': digest,
      'unet/config.json': digest,
      'vqvae/config.json': digest,
      'scheduler/scheduler_config.json': digest,
      'unet/diffusion_pytorch_model.fp16.safetensors': digest,
      'vqvae/diffusion_pytorch_model.fp16.safetensors': digest,
    }),
    weightsBytes: size,
    condition: image,
    width: v.literal(192),
    height: v.literal(144),
    seedBytes: v.literal(4),
    samples: v.strictTuple([sample, sample, sample]),
  }),
})
const language = v.strictObject({
  format: v.literal('MLM1'),
  bytes: v.literal(MODEL_BYTES),
  sha256: v.literal('3c48c0464335a7eac19ffd6e45039ec67817e40a558bea79a07e266573b79485'),
  seed: v.literal(1876),
  context: v.literal(6),
  embedding: v.literal(16),
  hidden: v.literal(64),
  epochs: v.literal(14),
  batch: v.literal(512),
  parameters: v.literal(26960),
  corpusBytes: v.literal(329648),
  corpusSha256: v.literal('5627d609c7e1d95dfe699b416d4f8144b456de44ca3d28d1dbc58318eef6d949'),
})
export type Collection = v.InferOutput<typeof collection>
export type RecordFile = v.InferOutput<typeof file>
export type ImageFile = v.InferOutput<typeof image>

export function parseCollection(raw: unknown): Collection {
  const data = v.parse(collection, raw)
  const { learned, diffusion } = data
  const ok =
    Object.entries(ORIGINAL).every(
      ([key, value]) => data.original[key as keyof RecordFile] === value,
    ) &&
    Object.entries(REFERENCE).every(
      ([key, value]) => data.source[key as keyof ImageFile] === value,
    ) &&
    learned.levels.every(
      (l, i) =>
        l.quality === [1, 4, 7][i] &&
        l.wire.file === `q${l.quality}.mif` &&
        l.output.file === `q${l.quality}.png` &&
        l.decoderTensorBytes < l.checkpoint.bytes &&
        l.checkpoint.file ===
          `bmshj2018-factorized-prior-${l.quality}-${l.checkpoint.sha256.slice(0, 8)}.pth.tar` &&
        l.wire.bytes >= 17 &&
        (l.wire.bytes - 9) % 4 === 0,
    ) &&
    diffusion.condition.file === 'condition.png' &&
    diffusion.samples.every(
      (s, i) => s.seed === [17, 83, 241][i] && s.output.file === `seed-${s.seed}.png`,
    ) &&
    new Set(diffusion.samples.map((s) => s.output.rgbSha256)).size === 3 &&
    (['unet', 'vqvae'] as const).reduce(
      (n, id) => n + diffusion.files[`${id}/diffusion_pytorch_model.fp16.safetensors`].bytes,
      0,
    ) === diffusion.weightsBytes
  if (!ok) throw new Error('Inconsistent model manifest')
  return data
}

export function parseLanguage(raw: unknown) {
  return v.parse(language, raw)
}

async function assertHash(bytes: Bytes, expected: string) {
  if (!globalThis.crypto?.subtle) return // Local non-secure origins can still run the exhibits.
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  const actual = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
  if (actual !== expected) throw new Error('The collection file failed its integrity check.')
}

async function asset(key: string) {
  const res = await fetch(`/collection/${key}`)
  if (!res.ok) throw new Error('This collection file is unavailable. Reconnect and try again.')
  return res
}

export async function readBytes(entry: RecordFile) {
  const bytes = new Uint8Array(await (await asset(entry.file)).arrayBuffer())
  if (bytes.length !== entry.bytes) throw new Error('Incomplete collection file.')
  await assertHash(bytes, entry.sha256)
  return bytes
}

async function decodeAsset(entry: ImageFile, bytes: Bytes, width: number, height: number) {
  const result = await decodePhoto(new Blob([bytes], { type: 'image/png' }))
  if (result.width !== width || result.height !== height)
    throw new Error('Unexpected image dimensions.')
  await assertHash(result.rgb, entry.rgbSha256)
  return result
}

export async function readImage(entry: ImageFile) {
  return decodeAsset(entry, await readBytes(entry), 768, 576)
}

// A single verified PNG backs the thumbnail, magnifier and every seed packet.
// Keep it only for this manifest's lifetime. A failed request can be retried.
const conditions = new WeakMap<Collection, Promise<{ png: Bytes; frame: Raster }>>()
export function readCondition(data: Collection) {
  const current = conditions.get(data)
  if (current) return current
  const { condition, width, height } = data.diffusion
  const result = readBytes(condition).then(async (png) => ({
    png,
    frame: await decodeAsset(condition, png, width, height),
  }))
  conditions.set(data, result)
  void result.catch(() => conditions.delete(data))
  return result
}

export async function loadCollection() {
  return parseCollection(await (await asset('images.json')).json())
}

export async function loadLanguage() {
  const model = parseLanguage(await (await asset('language.json')).json())
  const weights = await readBytes({
    file: 'predictor.bin',
    bytes: model.bytes,
    sha256: model.sha256,
  })
  return { predict: predictor(weights), model }
}

export async function loadReconstruction(
  data: Collection,
  source: Raster,
  mode: 'learned' | 'generative',
  index: number,
): Promise<Result> {
  if (!Number.isInteger(index) || index < 0 || index >= 3) throw new Error('Unknown reconstruction')
  const record = mode === 'learned' ? data.learned.levels[index] : data.diffusion.samples[index]
  const [decoded, packet] = await Promise.all([
    readImage(record.output),
    'wire' in record ? readBytes(record.wire) : readCondition(data).then(({ png }) => png),
  ])
  if ('wire' in record) readMif(packet, record.quality, source.width, source.height)
  const wire = 'seed' in record ? packSeed(packet, record.seed) : packet
  const metrics = measure(source, decoded)
  if (
    metrics.changed !== record.metrics.changed ||
    Math.abs(metrics.mae - record.metrics.mae) > 1e-8 ||
    metrics.psnr === null ||
    Math.abs(metrics.psnr - record.metrics.psnr) > 1e-8
  )
    throw new Error('Image metrics do not match the manifest.')
  return { decoded, wire, metrics }
}
