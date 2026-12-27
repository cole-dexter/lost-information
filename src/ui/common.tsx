import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import type { Bytes } from '../codec/pixels.ts'

export const chapters = [
  {
    id: 'lossless',
    name: 'Lossless',
    title: 'A perfect copy',
    tag: 'Gzip',
    intro: 'Fold a photograph into fewer bytes, then bring back every pixel.',
  },
  {
    id: 'lossy',
    name: 'Lossy',
    title: 'What slips away',
    tag: 'JPEG',
    intro: 'Set a smaller budget and see which details disappear first.',
  },
  {
    id: 'learned',
    name: 'Learned',
    title: 'A shared code',
    tag: 'Neural codec',
    intro: 'See how a trained decoder turns a short message into a picture.',
  },
  {
    id: 'generative',
    name: 'Generative',
    title: 'Possible wings',
    tag: 'Diffusion',
    intro: 'Compare three reconstructions made from one thumbnail.',
  },
  {
    id: 'language',
    name: 'Language',
    title: 'The next letter',
    tag: 'Prediction',
    intro: 'Watch a language model shrink predictable text, byte by byte.',
  },
] as const
export type Chapter = (typeof chapters)[number]['id']
export const wings = [
  {
    id: 'chamber',
    name: 'Chamber',
    title: 'The Reconstruction Chamber',
    intro: 'Take detail away. Compare two guesses before revealing the original.',
  },
  {
    id: 'arena',
    name: 'Arena',
    title: 'The Compression Arena',
    intro: 'Weigh the cost of sending a picture, a voice or a sentence.',
  },
  {
    id: 'thought',
    name: 'Thought',
    title: 'The Anatomy of a Thought',
    intro: 'Trace a byte through a live transformer and into a lossless message.',
  },
  {
    id: 'limits',
    name: 'Limits',
    title: 'The Limits of Intelligence',
    intro: 'Dissolve a pattern into noise and test four ways to predict it.',
  },
] as const
export type Wing = (typeof wings)[number]['id']
export type Route = 'foyer' | Chapter | Wing
export const rooms = [...chapters, ...wings]
export const routes: Route[] = ['foyer', ...rooms.map((c) => c.id)]
export const inWing = (route: Route): route is Wing => wings.some((room) => room.id === route)
export const name = 'The Museum of Lost Information'
export const fmt = (n: number) => n.toLocaleString('en-US')
export const num = (n: number) => String(n).padStart(2, '0')
export const bytes = (n: number) => `${fmt(n)} B`
export const pct = (n: number, base: number) =>
  `${((100 * n) / base).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`

const paths = {
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  back: 'M21 12H4m7-7-7 7 7 7',
  down: 'm6 9 6 6 6-6',
  upRight: 'M5 19 19 5M6 5h13v13',
  cross: 'm6 6 12 12M18 6 6 18',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  book: 'M12 6v15C9 19 6 18 2 18V3c4 0 7 1 10 3Zm0 0c3-2 6-3 10-3v15c-4 0-7 1-10 3',
  pause: 'M8 5v14m8-14v14',
  play: 'M7 4v16l12-8Z',
  expand: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  shrink: 'M9 3v6H3m18 0h-6V3M3 15h6v6m6 0v-6h6',
  drag: 'M5 8C3 9 2 10 2 12c0 3 4 5 10 5s10-2 10-5-4-5-10-5H8m3-3L8 7l3 3',
  check: 'M4 12l5 5L20 6',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  upload: 'M5 17v4h14v-4M12 16V3M6 9l6-6 6 6',
  save: 'M4 16v5h16v-5M12 3v13M6 10l6 6 6-6',
  info: 'M12 11v6m0-10v.1M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0Z',
  loupe: 'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM7 10.5h7m-3.5-3.5v7',
  split: 'M12 2v20M8 5H3v14h5m8-14h5v14h-5',
  sides: 'M2 5h8v14H2zm12 0h8v14h-8z',
  cube: 'm3 7 9-5 9 5-9 5zM3 7v10l9 5 9-5V7M12 12v10',
  reset: 'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  swap: 'M4 8h16l-4-4M20 16H4l4 4',
  sliders: 'M3 7h5m5 0h8M3 17h9m5 0h4M8 4v6m9 4v6',
  offline: 'M7 17H5a4 4 0 0 1 0-8 7 7 0 0 1 14 0 4 4 0 0 1 0 8h-2m-5-6v10m-4-4 4 4 4-4',
}
export type SymbolName = keyof typeof paths

export function Icon({ id, size = 18 }: { id: SymbolName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[id]} />
    </svg>
  )
}

export function Mark() {
  return (
    <svg
      width="34"
      height="38"
      aria-hidden="true"
      viewBox="0 0 34 38"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
    >
      <path d="M1 10 17 1l16 9-16 9zM1 10v18l16 9 16-9V10M17 19v18" />
      <path d="m1 16 16 9 16-9M1 22l16 9 16-9M6.5 7l16 9m-11-12 16 9" />
    </svg>
  )
}

export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ComponentChildren
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const previous = document.activeElement
    dialog.showModal()
    document.body.classList.add('locked')
    return () => {
      dialog.close()
      document.body.classList.remove('locked')
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div class="drawer">
        <header class="drawer-head">
          <h2>{title}</h2>
          <button type="button" class="round" onClick={close} aria-label="Close">
            <Icon id="cross" size={22} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Alert({
  message,
  retry,
  action = 'Try again',
}: {
  message: string
  retry?: () => void
  action?: string
}) {
  return (
    <div class="alert" role="alert">
      {message}{' '}
      {retry && (
        <button type="button" class="text-action" onClick={retry}>
          {action}
        </button>
      )}
    </div>
  )
}

export function save(data: Bytes, filename: string, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
export function saveJSON(data: unknown, filename: string) {
  save(new TextEncoder().encode(`${JSON.stringify(data, null, 2)}\n`), filename, 'application/json')
}
