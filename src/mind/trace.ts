import type { Bytes } from '../codec/pixels.ts'
import { arc, ring, type Scene, type Tone, type XYZ } from '../wings/volume.ts'
import type { Thought } from './coding.ts'
import { MODEL_NAME, TRANSFORMER_HASH } from './identity.ts'
import { projectStates } from './projection.ts'
import { attentionRow, probability, SCALE, type Trace, WINDOW } from './transformer.ts'

export const depths = ['Embed', 'Layer 1', 'Layer 2', 'Layer 3'] as const
export const tones: Tone[] = ['ice', 'mint', 'blue', 'violet']
export const options = depths.map((v, i) => [i, v] as const)
export const heads = [0, 1, 2, 3].map((i) => [i, `Head ${i + 1}`] as const)

export function span(data: Bytes, index: number) {
  if (index < 0 || index >= data.length) throw new Error('No UTF-8 byte here')
  let start = index,
    end = index + 1
  while (start > 0 && (data[start] & 192) === 128) start--
  while (end < data.length && (data[end] & 192) === 128) end++
  return {
    char: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      data.subarray(start, end),
    ),
    start,
    end,
  }
}
export function ranking(trace: Trace) {
  const { cdf, logits } = trace
  return Array.from({ length: 256 }, (_, byte) => ({
    byte,
    p: probability(cdf, byte),
    numerator: cdf[byte + 1] - cdf[byte],
    logit: logits[byte] / SCALE,
  })).sort((a, b) => b.p - a.p || a.byte - b.byte)
}
export function look(trace: Trace[], index: number) {
  const start = index - (index % WINDOW)
  const rows = trace.slice(start, index + 1)
  return { start, rows, frame: projectStates(rows) }
}
export type Context = ReturnType<typeof look>

/** All dots are measured states projected in the same basis. Straight paths connect
 * successive states. Curved paths on the inputs of the chosen layer show coefficients. */
export function constellation(
  context: Context,
  depth: number,
  head: number,
  label: (n: number) => string,
) {
  const { frame, rows, start } = context
  const i = rows.length - 1
  const target = rows[i]
  const attention = depth ? attentionRow(target, depth - 1, head) : []
  const peak = attention.length ? Math.max(...attention) : 1
  const strong = attention.indexOf(peak)
  const points = frame.positions.flat()
  const min = [0, 1, 2].map((k) => Math.min(...points.map((p) => p[k])))
  const max = [0, 1, 2].map((k) => Math.max(...points.map((p) => p[k])))
  const origin = min.map((v, k) => (v + max[k]) / 2)
  const extent = Math.max(...max.map((v, k) => (v - min[k]) / (k === 0 ? 2.04 : 1.35)), 0.05)
  const pos = (row: number, stage: number) =>
    frame.positions[row][stage].map((v, k) => (v - origin[k]) / extent) as XYZ
  const scene: Scene = { dots: [], lines: [], pitch: 0.13, yaw: -0.18 }
  for (const r of [1, 0.86, 0.72]) {
    scene.lines.push({
      points: ring(r, -0.77),
      color: 'steel',
      a: 0.17,
      width: 0.6,
      dash: r === 0.86,
    })
  }
  for (const [j, row] of rows.entries()) {
    const marked = i === j
    const key = start + j
    for (let stage = 0; stage < depths.length; stage++) {
      const here = pos(j, stage),
        focus = stage === depth
      const color = marked ? 'gold' : tones[stage]
      if (stage) {
        scene.lines.push({
          points: [pos(j, stage - 1), here],
          color,
          width: marked ? 1.65 : 1,
          a: marked ? 0.88 : stage <= depth ? 0.26 : 0.095,
          glow: marked,
        })
      }
      scene.dots.push({
        at: here,
        color,
        key,
        r: marked ? (focus ? 6.2 : 3.5) : focus ? 3.1 : 1.85,
        a: marked ? 1 : focus ? 0.92 : stage <= depth ? 0.54 : 0.29,
        ring: marked || (focus && attention[j] === peak),
        spark: marked,
        pin: marked && focus,
        label: marked && focus ? `Input ${label(row.symbol)} · ${depths[stage]}` : undefined,
      })
    }
    if (depth) {
      const weight = Math.sqrt(attention[j] / peak)
      const from = pos(j, depth - 1),
        to = pos(i, depth - 1)
      if (!marked)
        scene.lines.push({
          points: arc(from, to, 0.1 + 0.26 * Math.sin((j + 1) * 0.76) + 0.085 * (j % 3)),
          color: 'gold',
          width: 0.5 + weight * 1.5,
          a: 0.08 + 0.65 * weight,
          glow: weight > 0.45,
          flow: weight > 0.6,
        })
      if (j === strong && !marked)
        scene.dots.push({
          at: from,
          r: 4.8,
          key,
          color: 'gold',
          ring: true,
          label: `${label(row.symbol)} · ${(100 * attention[j]).toFixed(1)}%`,
        })
    }
  }
  return scene
}
export function traceRecord(result: Thought, index: number, context: Context) {
  const { packet, trace, embeddings, data, decoded } = result
  return {
    model: MODEL_NAME,
    sha256: TRANSFORMER_HASH,
    contextWindow: WINDOW,
    description:
      'Rows predict zero-based target bytes. Each input symbol is the preceding byte or 256 at reset. Final row is uncoded. Token, position, residuals and logits use integer units of 1/1024. Divide each head by its own sum. Adjacent CDF differences divided by CDF[256] give coding probabilities.',
    input: Array.from(data),
    decoded: Array.from(decoded),
    wire: Array.from(packet.wire),
    idealBits: packet.ideal,
    arithmeticBits: packet.bits,
    headerBits: 64,
    paddingBits: packet.wire.length * 8 - 64 - packet.bits,
    intervalUnits:
      'Inclusive 32-bit endpoints. Written counts cumulative bits after each real input byte excluding header and termination. Deferred counts pending middle-half cases.',
    intervals: result.intervals,
    rows: trace.map((row, i) => ({
      symbol: row.symbol,
      position: row.position,
      token: Array.from(embeddings[i].token),
      offset: Array.from(embeddings[i].offset),
      states: row.states.map((v) => Array.from(v)),
      attention: row.attention.map((a) =>
        [0, 1, 2, 3].map((h) =>
          Array.from(a.subarray(h * (row.position + 1), (h + 1) * (row.position + 1))),
        ),
      ),
      logits: Array.from(row.logits),
      cdf: Array.from(row.cdf),
    })),
    projection: {
      method: 'PCA after L2 normalization, all depths in selected prefix',
      start: context.start,
      endInclusive: index,
      ...context.frame,
    },
  }
}
