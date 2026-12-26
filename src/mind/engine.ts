import { useLayoutEffect, useState } from 'preact/hooks'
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
  if (kind === 'thought') return { model: await mtf }
  mlp ??= checked('collection', 'predictor.bin', MLP_HASH, MODEL_BYTES).catch((e) => {
    mlp = undefined
    throw e
  })
  const [model, network] = await Promise.all([mtf, mlp])
  return { model, mlp: network }
}
type Job<T> = { done: number; output?: T; error?: string }

/** A replaced request can never label stale results with the new settings.
 * Terminate in-flight work on navigation, failure, or another slider change. */
export function useEngine<K extends keyof Request>(kind: K, input: Request[K]) {
  const [attempt, bump] = useState(0)
  const [job, set] = useState<Job<Response[K]>>({ done: 0 })
  useLayoutEffect(() => {
    let worker: Worker | undefined,
      active = true
    set({ done: 0 })
    const fail = () => {
      worker?.terminate()
      if (active)
        set({
          done: 0,
          error:
            'Local inference failed. Check the model files and worker support on HTTPS or localhost.',
        })
    }
    const timer = setTimeout(
      () => {
        void weights(kind)
          .then((files) => {
            if (!active) return
            worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
            worker.onmessage = ({ data }: MessageEvent<Reply<Response[K]>>) => {
              if (!active) return
              if ('failed' in data) fail()
              else if ('done' in data) set({ done: data.done })
              else {
                worker?.terminate()
                set({ done: 0, output: data.output })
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
  return { ...job, retry: () => bump((n) => n + 1) }
}
