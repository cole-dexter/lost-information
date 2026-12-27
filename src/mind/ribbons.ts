import type { Bytes } from '../codec/pixels.ts'
import { hashBytes } from '../wings/files.ts'
import type { Scene, Tone, XYZ } from '../wings/volume.ts'
import { CODERS, type Coder, cost } from './coding.ts'
import { MLP_HASH, TRANSFORMER_HASH } from './identity.ts'
import { PERMUTATION_SEED, type Study, stats } from './limits.ts'

export type Axis = 'bytes' | Exclude<Coder, 'gzip'>
export function strands(study: Study, selected: number, axis: Axis, byte: number) {
  const { plan, trials } = study
  const scene: Scene = { dots: [], lines: [], yaw: -0.43, pitch: 0.14 }
  const colors: Tone[] = ['ice', 'blue', 'mint', 'violet', 'blue', 'ice', 'mint', 'blue']
  for (const [j, trial] of trials.entries()) {
    const focus = j === selected
    const color = focus ? 'gold' : colors[j]
    const points: XYZ[] = []
    for (let i = 0; i < plan.length; i++) {
      const t = i / (plan.length - 1)
      const turn = 2 * Math.PI * (j / trials.length + 1.5 * t)
      const v =
        axis === 'bytes'
          ? trial.input[i] / 255
          : -Math.log2(trial.packets[axis].probabilities[i]) / 16
      const r = 0.18 + 0.54 * v
      const at: XYZ = [(t - 0.5) * 2.18, Math.cos(turn) * r, Math.sin(turn) * r]
      points.push(at)
      const here = focus && byte === i
      scene.dots.push({
        at,
        key: j * plan.length + i,
        r: here ? 5 : focus ? 1.42 : 1.08,
        a: focus ? 1 : 0.78,
        color,
        pin: here,
        spark: here,
        ring: here,
        label: here
          ? `${i + 1} · ${axis === 'bytes' ? trial.input[i] : `${(v * 16).toFixed(2)} bits`}`
          : undefined,
      })
    }
    scene.lines.push({
      points,
      color,
      width: focus ? 1.42 : 0.84,
      a: focus ? 0.78 : 0.29,
      glow: focus,
    })
  }
  return scene
}
export function observations(study: Study) {
  return CODERS.map((coder) => {
    const values = study.trials.map((t) => t.packets[coder].wire.length)
    const summary = stats(values)
    return { coder, values, ...summary }
  })
}
export async function exportStudy(study: Study) {
  async function digest(data: Bytes) {
    return {
      bytes: data.length,
      hex: Array.from(data, (b) => b.toString(16).padStart(2, '0')).join(''),
      sha256: await hashBytes(data),
    }
  }
  return {
    version: 1,
    plan: study.plan,
    permutation: study.order
      ? {
          seed: PERMUTATION_SEED,
          method:
            'Fisher–Yates with xorshift32. Output j uses the listed zero-based input index at j.',
          order: study.order,
        }
      : null,
    sharedBytes: cost,
    randomness:
      study.plan.pattern === 'fresh' ? 'crypto.getRandomValues' : 'xorshift32 · fixed seeds',
    transformer: TRANSFORMER_HASH,
    mlp: MLP_HASH,
    units:
      'Packet lengths in bytes. SD uses n − 1. H0 is the in-sample order-zero plug-in estimate in bits per input byte. Ideal and bits are totals. Header in bytes. Gzip bits include block alignment.',
    summary: observations(study),
    trials: await Promise.all(
      study.trials.map(async (trial) => ({
        seed: trial.seed,
        input: await digest(trial.input),
        replaced: trial.replaced,
        H0: trial.entropy,
        packets: await Promise.all(
          CODERS.map(async (id) => {
            const { wire, ...rest } = trial.packets[id]
            return { ...rest, wire: await digest(wire) }
          }),
        ),
      })),
    ),
  }
}
