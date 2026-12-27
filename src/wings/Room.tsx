import type { ComponentType } from 'preact'
import { useErrorBoundary, useState } from 'preact/hooks'
import { Alert, type Wing } from '../ui/common.tsx'
import { useJob } from '../ui/jobs.ts'
import { TourNav } from '../ui/Shell.tsx'

export type ExhibitProps = { motion: boolean }
type Entry = () => Promise<{ default: ComponentType<ExhibitProps> }>
const entries: Record<Wing, Entry> = {
  chamber: () => import('../chamber/Chamber.tsx'),
  arena: () => import('../arena/Arena.tsx'),
  thought: () => import('../mind/Anatomy.tsx'),
  limits: () => import('../mind/Limits.tsx'),
}

export function Room({ route, motion }: ExhibitProps & { route: Wing }) {
  const [attempt, retry] = useState(0)
  const [failed, clear] = useErrorBoundary()
  const { value, error } = useJob(entries[route], attempt)
  const View = value?.default
  return (
    <main id="main" class={`wing wing-${route}`}>
      {error ? (
        // A failed module evaluation can persist for the life of this document.
        // Never reload automatically. An earlier room may hold a local photo.
        <Alert
          message="The room did not load. Check your connection or offline copy. Reloading clears local photos and text."
          retry={() => window.location.reload()}
          action="Reload this room"
        />
      ) : failed ? (
        <Alert
          message="We couldn’t open this room. Check your offline copy or connection."
          retry={() => {
            clear()
            retry((n) => n + 1)
          }}
        />
      ) : View ? (
        <View motion={motion} />
      ) : (
        <span role="status" class="loading">
          Opening the room…
        </span>
      )}
      <TourNav route={route} />
    </main>
  )
}
