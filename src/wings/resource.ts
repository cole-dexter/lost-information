import { useMemo, useState } from 'preact/hooks'
import { useJob } from '../ui/jobs.ts'

/** Only show data that belongs to this exact request. */
export function useResource<T>(task: () => Promise<T>) {
  const [attempt, again] = useState(0)
  const request = useMemo(() => async () => ({ task, result: await task() }), [task])
  const { pending, value, error } = useJob(request, attempt)
  return {
    data: !pending && value?.task === task ? value.result : undefined,
    error,
    retry: () => again((n) => n + 1),
  }
}
