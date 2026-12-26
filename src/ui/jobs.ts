import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { JpegSetting } from '../codec/jpeg.ts'
import type { Raster, Result } from '../codec/pixels.ts'
import type { Reply } from '../codec/worker.ts'

type Job<T> = { value?: T; error?: string; pending: boolean }
export const idle = { pending: false }
export function useJob<T>(task: (() => Promise<T>) | undefined, retry = 0) {
  const [job, setJob] = useState<Job<T>>(idle)
  useLayoutEffect(() => {
    if (!task) {
      setJob(idle)
      return
    }
    let active = true
    setJob((prior) => ({ value: prior.value, pending: true }))
    task()
      .then((value) => {
        if (active) setJob({ value, pending: false })
      })
      .catch(() => {
        if (active)
          setJob({
            error: 'This exhibit file is missing or failed its integrity check.',
            pending: false,
          })
      })
    return () => {
      active = false
    }
  }, [task, retry])
  return job
}

type Mode = 'gzip' | 'jpeg' | undefined
/** A dedicated worker owns one reference and a bounded JPEG cache. Request
 * IDs ensure an old response can never masquerade as the latest slider value. */
export function useCodec(
  source: Raster,
  mode: Mode,
  setting: JpegSetting,
  retry: number,
): Job<Result> {
  const [job, setJob] = useState<Job<Result> & { source?: Raster }>({ pending: !!mode })
  const worker = useRef<Worker | null>(null)
  const seq = useRef(0)
  const quality = 'quality' in setting ? setting.quality : undefined
  const target = 'target' in setting ? setting.target : undefined

  useLayoutEffect(() => {
    if (!mode) {
      setJob(idle)
      return
    }
    const failure = () =>
      setJob({
        source,
        pending: false,
        error: 'The local codec could not start. Other exhibits are still available.',
      })
    try {
      const active = new Worker(new URL('../codec/worker.ts', import.meta.url), { type: 'module' })
      worker.current = active
      active.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (data.id !== seq.current) return
        setJob(
          'result' in data
            ? { source, value: data.result, pending: false }
            : { source, error: data.error, pending: false },
        )
      }
      active.onerror = (e) => {
        e.preventDefault()
        failure()
      }
      active.postMessage({ mode: 'source', source })
      setJob({ source, pending: true })
      return () => {
        seq.current++
        active.terminate()
        worker.current = null
      }
    } catch {
      failure()
      return
    }
  }, [source, mode, retry])

  useLayoutEffect(() => {
    if (!worker.current || !mode) return
    const id = ++seq.current
    setJob((prior) => ({
      source,
      value: prior.source === source ? prior.value : undefined,
      pending: true,
    }))
    const timer = setTimeout(
      () => {
        worker.current?.postMessage({
          mode,
          id,
          setting: target === undefined ? { quality } : { target },
        })
      },
      mode === 'jpeg' ? 110 : 0,
    )
    return () => {
      clearTimeout(timer)
      seq.current++
    }
  }, [source, mode, quality, target, retry])
  // A new file can arrive while a difference view still has the previous dimensions.
  if (!mode) return idle
  return job.source === source ? job : { pending: true }
}
