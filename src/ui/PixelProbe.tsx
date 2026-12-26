import { useId } from 'preact/hooks'
import type { Raster } from '../codec/pixels.ts'

type Point = { x: number; y: number }
const index = (fraction: number, n: number) =>
  Math.min(n - 1, Math.max(0, Math.floor(fraction * n)))

/** The locator can reach a border pixel even after the crop itself hits the edge. */
export function pickPixel(image: Raster, focus: Point) {
  const x = index(focus.x, image.width)
  const y = index(focus.y, image.height)
  return {
    x,
    y,
    offset: 3 * (y * image.width + x),
    marker: {
      left: `${((x + 0.5) / image.width) * 100}%`,
      top: `${((y + 0.5) / image.height) * 100}%`,
    },
  }
}

type Props = {
  left: Raster
  right: Raster
  leftLabel: string
  rightLabel: string
  pixel: ReturnType<typeof pickPixel>
  move: (p: Point) => void
  active: boolean
  toggle: () => void
}

export function PixelProbe({
  left,
  right,
  leftLabel,
  rightLabel,
  pixel,
  move,
  active,
  toggle,
}: Props) {
  const { x, y, offset } = pixel
  const help = useId()
  const sample = (frame: Raster) => frame.rgb.subarray(offset, offset + 3).join(' ')
  return (
    <div class="caption probe">
      {active ? (
        <output class="pixel-data" aria-live="polite" aria-atomic="true">
          <span class="coordinate">
            X {x} · Y {y}
          </span>
          <span>
            {leftLabel} <b>{sample(left)}</b>
          </span>
          <span>
            {rightLabel} <b>{sample(right)}</b>
          </span>
        </output>
      ) : (
        <span>Move the small box to explore a detail.</span>
      )}
      <button
        type="button"
        aria-pressed={active}
        aria-describedby={active ? help : undefined}
        onClick={toggle}
        onKeyDown={(e) => {
          if (!active) return
          const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
          const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
          if (dx || dy) {
            e.preventDefault()
            move({
              x: (Math.max(0, Math.min(left.width - 1, x + dx)) + 0.5) / left.width,
              y: (Math.max(0, Math.min(left.height - 1, y + dy)) + 0.5) / left.height,
            })
          }
        }}
      >
        {active ? 'Hide RGB' : 'Read RGB'}
      </button>
      {active && (
        <span class="sr-only" id={help}>
          Arrow keys move by one pixel. Coordinates start at zero. Values are original red, green
          and blue levels before difference gain.
        </span>
      )}
    </div>
  )
}
