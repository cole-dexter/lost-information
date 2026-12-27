import * as v from 'valibot'
import { decodePhoto } from '../codec/import.ts'
import { measure, packSeed, type Raster } from '../codec/pixels.ts'
import type { Collection, ImageFile } from '../collection.ts'
import { hashBytes, indexFile, readFile } from '../wings/files.ts'
import { asset, COLLECTION_SHA, distortion, hash, modelRecords, photo } from '../wings/schema.ts'
import { grids, resize, retained } from './retained.ts'

export const CHAMBER_SHA = '84b99478903d354530d5bb8ae3c5da4cf8e0a1d5e5bf3e3750565e4d2619a8ad'
export const seeds = [17, 83, 241] as const
const subjects = ['tabby', 'morpho'] as const
const sample = v.strictObject({
  seed: v.picklist(seeds),
  wire: hash,
  output: photo,
  metrics: distortion,
})
const stage = v.strictObject({
  width: v.picklist(grids),
  condition: photo,
  inputRgb: hash,
  samples: v.strictTuple([sample, sample, sample]),
})
const subject = v.strictObject({
  id: v.picklist(subjects),
  source: photo,
  stages: v.strictTuple([stage, stage, stage]),
})
const manifest = v.strictObject({
  version: v.literal(1),
  modelsManifestSha256: v.literal(COLLECTION_SHA),
  original: v.strictObject({
    ...asset.entries,
    file: v.literal('tabby.jpg'),
    sha256: v.literal('d6f36b258f75379aa55ccbc76494d13c4bfb7ad3324332820477b3d671776c48'),
  }),
  crop: v.strictTuple([v.literal(0), v.literal(0), v.literal(2656), v.literal(1992)]),
  items: v.strictTuple([subject, subject]),
})
export type Subject = v.InferOutput<typeof subject>
export type Stage = v.InferOutput<typeof stage>
export type Draw = v.InferOutput<typeof sample>
export function parseChamber(raw: unknown, collection: Collection) {
  const data = v.parse(manifest, raw)
  const unique = new Set<string>()
  const expect = (ok: boolean) => {
    if (!ok) throw new Error('Conflicting reconstruction record')
  }
  function checkImage(item: ImageFile, name: string) {
    expect(item.file === `${name}.png` && !unique.has(item.file) && !unique.has(item.rgbSha256))
    unique.add(item.file)
    unique.add(item.rgbSha256)
  }
  for (const [i, item] of data.items.entries()) {
    expect(item.id === subjects[i])
    const cat = item.id === 'tabby'
    checkImage(item.source, cat ? 'tabby' : 'reference')
    if (!cat) expect(item.source.sha256 === collection.source.sha256)
    for (const [j, step] of item.stages.entries()) {
      const alias = !cat && j === 0
      const base = `${item.id}-${step.width}`
      expect(
        step.width === grids[j] &&
          step.condition.bytes < (j === 0 ? item.source.bytes : item.stages[j - 1].condition.bytes),
      )
      if (!j) expect(step.inputRgb === step.condition.rgbSha256)
      if (alias) expect(step.condition.sha256 === collection.diffusion.condition.sha256)
      checkImage(step.condition, alias ? 'condition' : base)
      for (const [k, draw] of step.samples.entries()) {
        expect(draw.seed === seeds[k] && !unique.has(draw.wire))
        unique.add(draw.wire)
        checkImage(draw.output, `${alias ? 'seed' : base}-${draw.seed}`)
        if (alias) expect(draw.output.sha256 === collection.diffusion.samples[k].output.sha256)
      }
    }
  }
  return {
    ...data,
    model: collection.diffusion,
    runtime: { ...collection.runtime, interopThreads: 1, processor: 'Intel Xeon Platinum 8370C' },
  }
}
export async function chamberRecords() {
  const [raw, collection] = await Promise.all([
    indexFile('chamber', 'chamber.json', CHAMBER_SHA),
    modelRecords(),
  ])
  return parseChamber(raw, collection)
}

// Scope this cache to one photograph. Fetch only the selected outputs and the retained
// conditions. The reference is requested on reveal only. Retry rejected assets.
export function openVault(specimen: Subject) {
  const frames = new WeakMap<ImageFile, Promise<{ frame: Raster; png: Uint8Array<ArrayBuffer> }>>()
  function image(entry: ImageFile, width: number) {
    const stored = frames.get(entry)
    if (stored) return stored
    const folder = /^(condition|reference|seed-[0-9]+)\.png$/.test(entry.file)
      ? 'collection'
      : 'chamber'
    const load = readFile(folder, entry).then(async (png) => {
      const frame = await decodePhoto(new Blob([png], { type: 'image/png' }))
      if (
        frame.width !== width ||
        frame.height !== (width * 3) / 4 ||
        (await hashBytes(frame.rgb)) !== entry.rgbSha256
      )
        throw new Error('Unexpected image grid')
      return { frame, png }
    })
    frames.set(entry, load)
    void load.catch(() => frames.delete(entry))
    return load
  }
  async function verify(index: number, indices: number[], reveal: boolean) {
    const step = specimen.stages[index]
    const draws = indices.map((i) => step.samples[i])
    if (draws.some((d) => !d)) throw new Error('Unknown seed')
    const [largest, small, pictures, ref] = await Promise.all([
      image(specimen.stages[0].condition, 192),
      image(step.condition, step.width),
      Promise.all(draws.map((d) => image(d.output, 768))),
      reveal ? image(specimen.source, 768) : undefined,
    ])
    const grid = retained(largest.frame, step.width)
    if (
      (await hashBytes(grid.rgb)) !== step.condition.rgbSha256 ||
      (await hashBytes(resize(grid, 192).rgb)) !== step.inputRgb
    )
      throw new Error('Different model inputs')
    if (ref && (await hashBytes(retained(ref.frame, step.width).rgb)) !== step.condition.rgbSha256)
      throw new Error('The reference did not produce this thumbnail')
    async function packet(draw: Draw, frame: Raster) {
      const wire = packSeed(small.png, draw.seed)
      if ((await hashBytes(wire)) !== draw.wire) throw new Error('Unexpected seeded packet')
      const score = ref ? measure(ref.frame, frame) : null
      if (
        score &&
        (score.changed !== draw.metrics.changed ||
          Math.abs(score.mae - draw.metrics.mae) > 1e-7 ||
          Math.abs((score.psnr ?? 0) - draw.metrics.psnr) > 1e-7)
      )
        throw new Error('Reconstruction score mismatch')
      return { draw, frame, wire, score }
    }
    const packets = await Promise.all(draws.map((d, i) => packet(d, pictures[i].frame)))
    return { packets, ref: ref?.frame, grid, condition: small.png }
  }
  async function open(index: number, a: number, b: number, reveal: boolean) {
    if (a === b) throw new Error('Select two distinct seeds')
    const {
      packets: [one, two],
      ...rest
    } = await verify(index, [a, b], reveal)
    return {
      ...rest,
      one,
      two,
      disagreement: measure(one.frame, two.frame),
    }
  }
  // Only request what is needed for a fixed-seed comparison, after reveal.
  function byWidth(seed: number) {
    const i = specimen.stages[0].samples.findIndex((sample) => sample.seed === seed)
    return Promise.all(
      specimen.stages.map(async (stage, index) => {
        const {
          packets: [item],
        } = await verify(index, [i], true)
        if (!item.score || item.draw.seed !== seed) throw new Error('Unverified comparison')
        return {
          frame: item.frame,
          width: stage.width,
          bytes: item.wire.length,
          wire: item.draw.wire,
          condition: stage.condition.sha256,
          inputRgb: stage.inputRgb,
          output: item.draw.output.sha256,
          whole: item.score.mae,
        }
      }),
    )
  }
  return { open, byWidth }
}
export type Vault = ReturnType<typeof openVault>
export type Proof = Awaited<ReturnType<Vault['open']>>
export type Records = Awaited<ReturnType<typeof chamberRecords>>

export function provenance(records: Records, subject: Subject) {
  const { model } = records
  return {
    version: 1,
    dependencies: {
      'chamber/chamber.json': CHAMBER_SHA,
      'collection/images.json': records.modelsManifestSha256,
    },
    subject: subject.id,
    reference: subject.source,
    format: 'Unsigned big-endian 32-bit seed, then the full retained PNG.',
    model: model.model,
    revision: model.revision,
    license: 'Apache-2.0',
    runtime: records.runtime,
    diffusers: model.version,
    weightsBytes: model.weightsBytes,
    files: model.files,
    steps: model.steps,
    scheduler: model.scheduler,
    eta: model.eta,
  }
}
