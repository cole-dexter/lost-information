/** Ephemeral inference worker. It never fetches, stores or logs a visitor's message. */
import type { Bytes } from '../codec/pixels.ts'
import { CODERS, type Coded, code, follow, type Thought } from './coding.ts'
import { experiment, type Plan, type Study } from './limits.ts'
import { readTransformer } from './transformer.ts'

export type Request = {
  thought: Bytes
  limits: Plan
  text: Bytes
}
export type Response = {
  thought: Thought
  limits: Study
  text: Coded[]
}
export type Query = { [K in keyof Request]: { kind: K; input: Request[K] } }[keyof Request]
type Message = Query & { model: Bytes; mlp?: Bytes }
export type Reply<T> = { output: T } | { done: number } | { failed: true }

self.onmessage = ({ data }: MessageEvent<Message>) => {
  try {
    const weights = readTransformer(data.model)
    if (data.kind === 'thought') {
      self.postMessage({ output: follow(data.input, weights) })
      return
    }
    if (!data.mlp) throw new Error('Missing shared predictor')
    const models = { weights, mlp: data.mlp }
    if (data.kind === 'limits') {
      const output = experiment(data.input, models, (done) => self.postMessage({ done }))
      self.postMessage({ output })
    } else {
      const input = data.input
      self.postMessage({ output: CODERS.map((id) => code(input, models, id)) })
    }
  } catch {
    self.postMessage({ failed: true })
  }
}
