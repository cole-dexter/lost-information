import * as v from 'valibot'
import { type Collection, REFERENCE } from '../collection.ts'
import { indexFile } from '../wings/files.ts'
import { asset, digest, distortion, modelRecords, photo, size } from '../wings/schema.ts'
import { matched } from './metrics.ts'

export const AUDIO_SHA = 'a34813e5839a85bf38cbb69c32163a262d183a61dadca4a6d8612bde2409b8c9'
export const IMAGE_SHA = '11bf83f2245e9e19ea36c9ec33ade02846d70960b7af49892086c549c24e48bf'
const score = v.strictObject({
  ...distortion.entries,
  ssim: v.pipe(v.number(), v.minValue(-1), v.maxValue(1)),
})
const pair = v.strictObject({
  quality: v.picklist([9, 29, 82]),
  level: v.picklist([1, 4, 7]),
  jpeg: v.strictObject({ ...photo.entries, framing: size, score }),
  learned: score,
})
const images = v.strictObject({
  version: v.literal(1),
  source: v.literal(REFERENCE.rgbSha256),
  gzip: digest,
  pairs: v.strictTuple([pair, pair, pair]),
})
export function parseImages(raw: unknown, collection: Collection) {
  const record = v.parse(images, raw)
  const pairs = record.pairs.map((item, i) => {
    const { level, quality, jpeg, learned } = item
    const model = collection.learned.levels[i]
    if (
      level !== model.quality ||
      quality !== [9, 29, 82][i] ||
      jpeg.file !== `q${quality}.jpg` ||
      jpeg.framing >= jpeg.bytes ||
      !matched(jpeg.bytes, model.wire.bytes) ||
      learned.changed !== model.metrics.changed ||
      Math.abs(learned.mae - model.metrics.mae) > 1e-8 ||
      Math.abs(learned.psnr - model.metrics.psnr) > 1e-8
    )
      throw new Error('Invalid image pairing.')
    return { ...item, model }
  })
  return { ...record, pairs }
}
export type Gallery = ReturnType<typeof parseImages>
export async function imageRecords() {
  const [index, models] = await Promise.all([
    indexFile('arena', 'images.json', IMAGE_SHA),
    modelRecords(),
  ])
  return parseImages(index, models)
}

const wav = v.strictObject({ ...asset.entries, bytes: v.literal(570284) })
const clip = v.strictObject({
  id: v.picklist(['encodec', 'opus']),
  pair: v.picklist([3, 6, 12, 24]),
  targetBps: size,
  packet: asset,
  framing: size,
  output: wav,
  metrics: v.strictObject({
    mae: v.pipe(v.number(), v.minValue(0), v.maxValue(65535)),
    snr: v.pipe(v.number(), v.finite()),
    lsd: v.pipe(v.number(), v.minValue(0), v.maxValue(110)),
    exact: v.literal(false),
  }),
})
const audio = v.strictObject({
  version: v.literal(1),
  model: v.strictObject({
    id: v.literal('facebook/encodec_48khz'),
    revision: v.literal('c3def8e7185ac8c8efdce6eb8c4a651e487a503e'),
    license: v.literal('MIT'),
    files: v.strictObject({ 'config.json': digest, 'model.safetensors': digest }),
    decoderBytes: v.literal(38100440),
    transformers: v.literal('5.27.1'),
    torch: v.literal('2.13.0+cpu'),
  }),
  text: v.literal('The picture is gone. What did you keep?'),
  rate: v.literal(48000),
  samples: v.literal(142560),
  source: wav,
  codecs: v.pipe(v.array(clip), v.length(8)),
  lossless: v.strictObject({ packet: asset, framing: size, exact: v.literal(true) }),
})
export type Sound = v.InferOutput<typeof audio>
export type Clip = v.InferOutput<typeof clip>
export function parseAudio(raw: unknown) {
  const data = v.parse(audio, raw)
  if (
    data.source.file !== 'voice.wav' ||
    data.lossless.packet.file !== 'voice.flac' ||
    data.lossless.framing >= data.lossless.packet.bytes ||
    data.model.files['model.safetensors'].bytes !== 76291152 ||
    data.model.files['config.json'].bytes !== 803 ||
    new Set(data.codecs.map((c) => c.output.sha256)).size !== 8
  )
    throw new Error('Invalid recording.')
  for (const [i, c] of data.codecs.entries()) {
    const target = [3, 6, 12, 24][i >> 1],
      learned = i % 2 === 0
    const base = `${learned ? 'encodec' : 'opus'}-${target}`
    if (
      c.pair !== target ||
      c.id !== (learned ? 'encodec' : 'opus') ||
      c.packet.file !== base + (learned ? '.mec' : '.opus') ||
      c.output.file !== `${base}.wav` ||
      c.targetBps !== 1000 * target - (learned ? 0 : 600) ||
      c.framing >= c.packet.bytes ||
      (learned
        ? c.framing !== 26 || c.packet.bytes !== 26 + 375 * target
        : !matched(c.packet.bytes, data.codecs[i - 1].packet.bytes))
    )
      throw new Error('Invalid audio pairing.')
  }
  return data
}
export async function soundRecords() {
  return parseAudio(await indexFile('sound', 'audio.json', AUDIO_SHA))
}
