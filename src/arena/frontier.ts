import { type Coded, cost, NAMES } from '../mind/coding.ts'
import type { Scene, Tone, XYZ } from '../wings/volume.ts'
import { DURATION } from './audio.ts'
import { amortized, frontier, smallerBatch } from './metrics.ts'
import type { Gallery, Sound } from './records.ts'

export type Medium = 'image' | 'audio' | 'text'
export type Entry = {
  name: string
  short: string
  wire: number
  header: number
  weights: number
  error: number
  rate: number
  pair: number
  color: Tone
}
export type Match = { rows: Entry[]; unit: string; measure: string; raw: number }
export const rates = ['bits/pixel', 'kb/s', 'bits/byte']
export function imageMatch(data: Gallery, absolute: boolean): Match {
  const raw = 768 * 576 * 3
  const rows: Entry[] = []
  for (const [i, { model, jpeg, learned, level, quality }] of data.pairs.entries()) {
    rows.push({
      name: `JPEG Q${quality}`,
      short: `J${quality}`,
      wire: jpeg.bytes,
      weights: 0,
      header: jpeg.framing,
      rate: (8 * jpeg.bytes) / (768 * 576),
      error: absolute ? jpeg.score.mae : 1 - jpeg.score.ssim,
      pair: i,
      color: 'ice',
    })
    rows.push({
      name: `Learned L${level}`,
      short: `L${level}`,
      wire: model.wire.bytes,
      weights: model.decoderTensorBytes,
      header: 9,
      rate: (8 * model.wire.bytes) / (768 * 576),
      error: absolute ? learned.mae : 1 - learned.ssim,
      pair: i,
      color: 'gold',
    })
  }
  rows.push({
    name: 'RGB gzip',
    short: 'Gzip',
    wire: data.gzip.bytes,
    weights: 0,
    header: 18,
    error: 0,
    rate: (8 * data.gzip.bytes) / (768 * 576),
    pair: -1,
    color: 'mint',
  })
  return { rows, unit: rates[0], measure: absolute ? 'MAE' : '1 − SSIM-8', raw }
}
export function audioMatch(data: Sound, absolute: boolean): Match {
  const raw = data.samples * 4
  const rows: Entry[] = data.codecs.map((c, i) => {
    const model = c.id === 'encodec'
    return {
      name: `${model ? 'EnCodec' : 'Opus'} · ${c.pair}`,
      short: `${model ? 'E' : 'O'}${c.pair}`,
      wire: c.packet.bytes,
      header: c.framing,
      weights: model ? data.model.decoderBytes : 0,
      rate: (8 * c.packet.bytes) / (1000 * DURATION),
      error: absolute ? c.metrics.mae : c.metrics.lsd,
      pair: i >> 1,
      color: model ? 'gold' : 'ice',
    }
  })
  rows.push({
    name: 'FLAC',
    short: 'FLAC',
    wire: data.lossless.packet.bytes,
    weights: 0,
    header: data.lossless.framing,
    error: 0,
    rate: (8 * data.lossless.packet.bytes) / (1000 * DURATION),
    pair: -1,
    color: 'mint',
  })
  return { rows, unit: rates[1], measure: absolute ? 'PCM MAE' : 'Spectral dB', raw }
}
export function textMatch(packets: Coded[], raw: number): Match {
  const rows: Entry[] = packets.map(({ coder, wire, header }, i) => ({
    name: NAMES[coder],
    short: ['Gzip', 'KT', 'MLP', 'MTF1'][i],
    wire: wire.length,
    weights: cost[coder],
    header,
    rate: (wire.length * 8) / raw,
    error: 0,
    pair: i,
    color: (['ice', 'mint', 'violet', 'gold'] as const)[i],
  }))
  return { rows, unit: rates[2], measure: 'Wrong bytes', raw }
}
export function batchComparisons(match: Match, medium: Medium) {
  return match.rows
    .filter((r) => r.weights > 0)
    .map((model) => {
      const conventional =
        medium === 'text'
          ? match.rows[0]
          : match.rows.find((row) => row.pair === model.pair && row.weights === 0)
      if (!conventional || conventional.weights) throw new Error('Missing conventional comparison')
      return {
        model: model.name,
        baseline: conventional.name,
        weights: model.weights,
        ...smallerBatch(model.wire, model.weights, conventional.wire),
      }
    })
}
export function compare(match: Match, items: number | null) {
  const rows = match.rows.map((r, i) => ({
    ...r,
    index: i,
    amount: items === null ? r.wire : amortized(r.wire, r.weights, items),
  }))
  const curve = frontier(
    rows,
    (r) => r.amount,
    (r) => r.error,
  )
  const costs = rows.map((r) => Math.log10(r.amount))
  const low = Math.min(...costs),
    high = Math.max(...costs)
  const tallest = Math.max(...rows.map((r) => r.error)) || 1
  const biggest = Math.max(...rows.map((r) => r.weights))
  const plotted = rows.map((row, i) => ({
    ...row,
    efficient: curve.includes(row),
    x: high === low ? 0.5 : (costs[i] - low) / (high - low),
    y: row.error / tallest,
    z: row.weights / biggest || 0,
  }))
  return { plotted, path: curve.map((p) => p.index), low, high, tallest, biggest }
}
export type Results = ReturnType<typeof compare>

export function arenaScene(results: Results, selected: number) {
  const scene: Scene = { dots: [], lines: [], yaw: -0.47, pitch: 0.36, scale: 0.94 }
  const coord = (x: number, y: number, z: number): XYZ => [
    (x - 0.5) * 1.86,
    (y - 0.5) * 1.22,
    (z - 0.5) * 0.98,
  ]
  for (let i = 0; i <= 8; i++) {
    const r = i / 8
    scene.lines.push({
      points: [coord(r, 0, 0), coord(r, 0, 1)],
      color: 'steel',
      a: i % 4 ? 0.18 : 0.45,
    })
    scene.lines.push({
      points: [coord(0, 0, r), coord(1, 0, r)],
      color: 'steel',
      a: i % 4 ? 0.18 : 0.45,
    })
    if (!(i % 2))
      scene.lines.push({
        points: [coord(0, r, 0), coord(1, r, 0)],
        color: 'steel',
        a: 0.36,
        dash: i > 0,
      })
  }
  for (const x of [0, 1])
    scene.lines.push({ points: [coord(x, 0, 0), coord(x, 1, 0)], color: 'steel', a: 0.4 })
  const trail = results.path.map((i) => results.plotted[i]).map((p) => coord(p.x, p.y, p.z))
  scene.lines.push({ points: trail, color: 'mint', a: 0.87, glow: true, width: 1.55, dash: true })
  const label = (s: string, p: XYZ) => scene.dots.push({ at: p, r: 0, color: 'ice', label: s })
  label('More bytes', coord(1.03, 0, 0.5))
  label('Error', coord(0, 1.06, 0))
  label('Weights', coord(0, 0, 1.08))
  for (const row of results.plotted) {
    const active = selected === row.index
    const at = coord(row.x, row.y, row.z)
    const base = coord(row.x, 0, row.z)
    scene.lines.push({
      points: [at, base],
      color: row.color,
      a: active ? 0.7 : 0.24,
      glow: true,
      width: active ? 1.7 : 1,
    })
    scene.dots.push({ at: base, r: 2, color: row.color, a: 0.6 })
    scene.dots.push({
      at,
      r: active ? 8 : 5,
      color: row.color,
      key: row.index,
      ring: row.efficient,
      pin: active,
      label: active ? row.name : row.short,
      spark: true,
    })
  }
  return scene
}
