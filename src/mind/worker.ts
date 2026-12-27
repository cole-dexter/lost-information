/** Ephemeral inference worker. It never fetches, stores or logs a visitor's message. */
import type { Bytes } from '../codec/pixels.ts'
import { CODERS, type Coded, code, follow, type Thought } from './coding.ts'
import { continuation } from './continue.ts'
import {
  type Control,
  experiment,
  noiseSeries,
  type Plan,
  permute,
  RandomnessUnavailable,
  type Size,
  type Study,
} from './limits.ts'
import { readTransformer } from './transformer.ts'

export type Request = {
  thought: Bytes
  continuation: Bytes
  limits: Plan
  shuffle: Control
  sweep: Size
  text: Bytes
}
export type Response = {
  thought: Thought
  continuation: ReturnType<typeof continuation>
  limits: Study
  shuffle: Study
  sweep: Study[]
  text: Coded[]
}
export type Query = { [K in keyof Request]: { kind: K; input: Request[K] } }[keyof Request]
type Message = Query & { model: Bytes; mlp?: Bytes }
export type Reply<T> = { output: T } | { done: number } | { failed: 'randomness' | 'inference' }

self.onmessage = ({ data }: MessageEvent<Message>) => {
  try {
    const weights = readTransformer(data.model)
    if (data.kind === 'continuation') {
      self.postMessage({ output: continuation(data.input, weights) })
      return
    }
    if (data.kind === 'thought') {
      self.postMessage({ output: follow(data.input, weights) })
      return
    }
    if (!data.mlp) throw new Error('Missing shared predictor')
    const models = { weights, mlp: data.mlp }
    const next = (done: number) => self.postMessage({ done })
    if (data.kind === 'sweep') {
      self.postMessage({ output: noiseSeries(data.input, models, next) })
    } else if (data.kind === 'limits' || data.kind === 'shuffle') {
      const output =
        data.kind === 'limits'
          ? experiment(data.input, models, next)
          : permute(data.input, models, next)
      self.postMessage({ output })
    } else {
      const input = data.input
      self.postMessage({ output: CODERS.map((id) => code(input, models, id)) })
    }
  } catch (error) {
    self.postMessage({
      failed: error instanceof RandomnessUnavailable ? 'randomness' : 'inference',
    })
  }
}
