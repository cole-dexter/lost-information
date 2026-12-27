import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Bytes } from '../codec/pixels.ts'
import { MODEL_BYTES } from '../codec/predictor.ts'
import { checked } from '../wings/files.ts'
import { MLP_HASH, TRANSFORMER_HASH } from './identity.ts'
import { TRANSFORMER_BYTES } from './transformer.ts'
import type { Reply, Request, Response } from './worker.ts'

let mtf: Promise<Bytes> | undefined
let mlp: Promise<Bytes> | undefined

// Only the tiny shared models are kept across experiments. Retry a failed download.
async function weights(kind: keyof Request) {
  mtf ??= checked('mind', 'transformer.bin', TRANSFORMER_HASH, TRANSFORMER_BYTES).catch((e) => {
    mtf = undefined
    throw e
  })
  if (kind === 'thought' || kind === 'continuation') return { model: await mtf }
  mlp ??= checked('collection', 'predictor.bin', MLP_HASH, MODEL_BYTES).catch((e) => {
    mlp = undefined
    throw e
  })
  const [model, network] = await Promise.all([mtf, mlp])
  return { model, mlp: network }
}
type Job<T> = { input?: Request[keyof Request]; done: number; output?: T; error?: string }

/** A replaced request can never label stale results with the new settings.
 * Terminate in-flight work on navigation, failure, or another slider change. */
export function useEngine<K extends keyof Request>(kind: K, input: Request[K]) {
  const [attempt, bump] = useState(0)
  const [job, set] = useState<Job<Response[K]>>({ done: 0 })
  // A completed worker has no input of its own. Reuse it within this room so
  // submitting a message needs no script fetch, even if connectivity disappears.
  const idle = useRef<Worker | undefined>(undefined)
  useLayoutEffect(
    () => () => {
      idle.current?.terminate()
      idle.current = undefined
    },
    [],
  )
  useLayoutEffect(() => {
    let worker: Worker | undefined,
      active = true
    set({ done: 0 })
    const fail = (cause?: unknown) => {
      worker?.terminate()
      if (active)
        set({
          done: 0,
          input,
          error:
            cause === 'randomness'
              ? 'Secure randomness is unavailable in this browser. Select Seeded bytes for a reproducible comparison.'
              : 'Local inference failed. Check the model files and worker support on HTTPS or localhost.',
        })
    }
    const timer = setTimeout(
      () => {
        void weights(kind)
          .then((files) => {
            if (!active) return
            worker =
              idle.current ??
              new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
            idle.current = undefined
            worker.onmessage = ({ data }: MessageEvent<Reply<Response[K]>>) => {
              if (!active || !worker) return
              if ('failed' in data) fail(data.failed)
              else if ('done' in data) set({ input, done: data.done })
              else {
                worker.onmessage = null
                worker.onerror = null
                worker.onmessageerror = null
                idle.current = worker
                worker = undefined
                set({ input, done: 0, output: data.output })
              }
            }
            worker.onerror = (e) => {
              e.preventDefault()
              fail()
            }
            worker.onmessageerror = fail
            worker.postMessage({ kind, input, ...files })
          })
          .catch(fail)
      },
      kind === 'limits' ? 125 : 0,
    )
    return () => {
      active = false
      clearTimeout(timer)
      worker?.terminate()
    }
  }, [kind, input, attempt])
  return { ...(job.input === input ? job : { done: 0 }), retry: () => bump((n) => n + 1) }
}
