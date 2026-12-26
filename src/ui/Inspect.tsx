import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { difference, type Raster, rgba } from '../codec/pixels.ts'
import { Icon } from './common.tsx'

export function Photo({ frame, label }: { frame: Raster; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) ctx.putImageData(new ImageData(rgba(frame), frame.width, frame.height), 0, 0)
  }, [frame])
  return (
    <canvas ref={canvas} width={frame.width} height={frame.height} role="img" aria-label={label} />
  )
}

type Focus = { x: number; y: number }

function Overview({
  frame,
  focus,
  move,
  zoom,
}: {
  frame: Raster
  focus: Focus
  move: (p: Focus) => void
  zoom: number
}) {
  const active = useRef(false)
  function locate(node: HTMLElement, x: number, y: number) {
    const box = node.getBoundingClientRect()
    move({ x: (x - box.left) / box.width, y: (y - box.top) / box.height })
  }
  return (
    <button
      type="button"
      class="overview"
      aria-label="Move detail area with pointer or arrow keys"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        active.current = true
        locate(e.currentTarget, e.clientX, e.clientY)
      }}
      onPointerMove={(e) => {
        if (active.current) locate(e.currentTarget, e.clientX, e.clientY)
      }}
      onLostPointerCapture={() => {
        active.current = false
      }}
      onKeyDown={(e) => {
        const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
        const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
        if (dx || dy) {
          e.preventDefault()
          move({ x: focus.x + dx * 0.035, y: focus.y + dy * 0.035 })
        }
      }}
      onClick={(e) => {
        if (e.detail === 0) move({ x: 0.5, y: 0.5 })
      }}
    >
      <Photo frame={frame} label="Reference overview" />
      <span
        style={{
          width: `${100 / zoom}%`,
          height: `${100 / zoom}%`,
          left: `${100 * focus.x}%`,
          top: `${100 * focus.y}%`,
        }}
      />
    </button>
  )
}

type Props = {
  left: Raster
  right: Raster
  leftLabel: string
  rightLabel: string
  differenceMode: boolean
  paired: boolean
  setPaired: (b: boolean) => void
}
const clamp = (v: number, z: number) => Math.max(0.5 / z, Math.min(1 - 0.5 / z, v))

export function Inspect({
  left,
  right,
  leftLabel,
  rightLabel,
  differenceMode,
  paired,
  setPaired,
}: Props) {
  const [split, setSplit] = useState(50)
  const [zoom, setZoom] = useState(1)
  const [gain, setGain] = useState(6)
  const [focus, setFocus] = useState({ x: 0.715, y: 0.432 })
  const error = useMemo(
    () => (differenceMode ? difference(left, right, gain) : undefined),
    [differenceMode, left, right, gain],
  )
  const pair = !differenceMode && paired
  const point = { x: clamp(focus.x, zoom), y: clamp(focus.y, zoom) }
  const style = {
    width: `${100 * zoom}%`,
    height: `${100 * zoom}%`,
    left: `${(0.5 - point.x * zoom) * 100}%`,
    top: `${(0.5 - point.y * zoom) * 100}%`,
  }
  const [ratio, setRatio] = useState(1)
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!host.current) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (height > 0) setRatio(width / height)
    })
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [])

  const aspect = left.width / left.height
  const displayAspect = aspect * (pair ? 2 : 1)
  const bounds = displayAspect > ratio ? { width: '100%' } : { height: '100%' }
  const active = useRef(false)
  function move(node: HTMLElement, x: number) {
    const box = node.getBoundingClientRect()
    setSplit(Math.max(0, Math.min(100, Math.round((100 * (x - box.left)) / box.width))))
  }

  const first = error ?? left
  return (
    <div class="inspect">
      <div class="photo-space" ref={host}>
        <div
          class={`photograph ${pair ? 'pair' : 'wipe'} ${zoom > 1 ? 'detail' : ''}`}
          style={{ ...bounds, aspectRatio: String(displayAspect) }}
        >
          <div class="photo-half">
            <div class="crop" style={style}>
              <Photo
                frame={first}
                label={error ? `Absolute RGB difference times ${gain}` : leftLabel}
              />
            </div>
            <span class="label label-left">{error ? `Difference ×${gain}` : leftLabel}</span>
          </div>
          {!error && (
            <>
              <div
                class="photo-half right"
                style={pair ? undefined : { clipPath: `inset(0 0 0 ${split}%)` }}
              >
                <div class="crop" style={style}>
                  <Photo frame={right} label={rightLabel} />
                </div>
                <span class="label label-right">{rightLabel}</span>
              </div>
              {!pair && (
                <>
                  <span class="seam" aria-hidden="true" style={{ left: `${split}%` }}>
                    <span>
                      <Icon id="swap" size={18} />
                    </span>
                  </span>
                  <input
                    aria-label="Comparison divider"
                    aria-valuetext={`${split}% ${leftLabel}, ${100 - split}% ${rightLabel}`}
                    type="range"
                    min={0}
                    max={100}
                    value={split}
                    class="divider"
                    onInput={(e) => setSplit(e.currentTarget.valueAsNumber)}
                    onPointerDown={(e) => {
                      if (!e.isPrimary) return
                      e.preventDefault()
                      e.currentTarget.focus({ preventScroll: true })
                      e.currentTarget.setPointerCapture(e.pointerId)
                      active.current = true
                      move(e.currentTarget, e.clientX)
                    }}
                    onPointerMove={(e) => {
                      if (active.current) move(e.currentTarget, e.clientX)
                    }}
                    onLostPointerCapture={() => {
                      active.current = false
                    }}
                  />
                </>
              )}
            </>
          )}
        </div>
        {zoom > 1 && <Overview zoom={zoom} frame={left} focus={point} move={setFocus} />}
      </div>
      <div class="inspect-tools">
        {!error ? (
          <button type="button" class="text-action" onClick={() => setPaired(!paired)}>
            {pair ? (
              <>
                <Icon id="split" />
                Use divider
              </>
            ) : (
              <>
                <Icon id="sides" />
                Side by side
              </>
            )}
          </button>
        ) : (
          <label class="text-action">
            Gain
            <select
              aria-label="Difference gain"
              value={gain}
              onChange={(e) => setGain(Number(e.currentTarget.value))}
            >
              {[1, 6, 16].map((g) => (
                <option key={g} value={g}>
                  {g}×
                </option>
              ))}
            </select>
          </label>
        )}
        <fieldset class="choice zoom" aria-label="Magnification">
          {[1, 4, 8].map((z) => (
            <button
              key={z}
              type="button"
              aria-label={z === 1 ? 'Fit image' : `Magnify ${z} times`}
              aria-pressed={z === zoom}
              onClick={() => setZoom(z)}
            >
              {z}×
            </button>
          ))}
        </fieldset>
      </div>
      <p class="caption">
        {zoom > 1
          ? 'Move the box on the small image to inspect another detail.'
          : error
            ? 'Black means identical. Brighter channels show larger errors.'
            : pair
              ? 'Both frames show the same area. Magnify to compare fine detail.'
              : 'Drag the divider or use its arrow keys to reveal either image.'}
      </p>
    </div>
  )
}
