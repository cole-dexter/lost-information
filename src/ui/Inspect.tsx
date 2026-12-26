import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { difference, type Raster, rgba } from '../codec/pixels.ts'
import { Icon } from './common.tsx'
import { camera, fraction } from './geometry.ts'
import { PixelProbe, pickPixel } from './PixelProbe.tsx'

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
  visible,
  hostRatio,
}: {
  frame: Raster
  focus: Focus
  move: (p: Focus) => void
  visible: ReturnType<typeof camera>['visible']
  hostRatio: number
}) {
  const active = useRef(false)
  const aspect = frame.width / frame.height
  const shape = Math.max(0.72, Math.min(1.75, aspect))
  const w = Math.min(1, aspect / shape)
  const h = Math.min(1, shape / aspect)
  function locate(node: HTMLElement, x: number, y: number) {
    const box = (node.querySelector('canvas') ?? node).getBoundingClientRect()
    move({
      x: fraction((x - box.left) / box.width),
      y: fraction((y - box.top) / box.height),
    })
  }
  return (
    <button
      type="button"
      class="overview"
      style={{
        aspectRatio: String(shape),
        maxWidth: `${(36 * shape) / hostRatio}%`,
        '--map-width': `${100 * w}%`,
        '--map-height': `${100 * h}%`,
      }}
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
          move({ x: fraction(focus.x + dx * 0.035), y: fraction(focus.y + dy * 0.035) })
        }
      }}
      onClick={(e) => {
        if (e.detail === 0) move({ x: 0.5, y: 0.5 })
      }}
    >
      <Photo frame={frame} label="Overview of the left image" />
      <span
        style={{
          width: `${100 * visible.width * w}%`,
          height: `${100 * visible.height * h}%`,
          left: `${50 + (visible.x - 0.5) * w * 100}%`,
          top: `${50 + (visible.y - 0.5) * h * 100}%`,
        }}
      />
    </button>
  )
}

// Keep the same spot and magnification when a different comparison file loads.
export function useLens(wingDetail: boolean) {
  const [split, setSplit] = useState(50)
  const [zoom, setZoom] = useState(wingDetail ? 4 : 1)
  const [gain, setGain] = useState(6)
  const [reading, setReading] = useState(false)
  // Start the generative comparison on one pale marking along the wing.
  const [focus, setFocus] = useState(
    wingDetail ? { x: 626.5 / 768, y: 268.5 / 576 } : { x: 0.832, y: 0.433 },
  )
  return { split, setSplit, zoom, setZoom, gain, setGain, focus, setFocus, reading, setReading }
}

type Props = {
  left: Raster
  right: Raster
  leftLabel: string
  rightLabel: string
  differenceMode: boolean
  lens: ReturnType<typeof useLens>
  paired: boolean
  setPaired: (b: boolean) => void
}

export function Inspect({
  left,
  right,
  leftLabel,
  rightLabel,
  differenceMode,
  lens,
  paired,
  setPaired,
}: Props) {
  const { split, setSplit, zoom, setZoom, gain, setGain, focus, setFocus } = lens
  const probing = lens.reading && zoom > 1
  const pixel = pickPixel(left, focus)
  const error = useMemo(
    () => (differenceMode ? difference(left, right, gain) : undefined),
    [differenceMode, left, right, gain],
  )
  const pair = !differenceMode && paired
  const [ratio, setRatio] = useState(1)
  const { frame, span, padded, visible, style } = camera(
    left.width / left.height,
    ratio,
    pair,
    zoom,
    focus,
  )
  const seam = split === 0 || split === 100 ? split : 50 + (split - 50) * span
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!host.current) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (height > 0 && width > 0) setRatio(width / height)
    })
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [])

  const bounds = frame >= ratio ? { width: '100%' } : { height: '100%' }
  const active = useRef(false)
  function move(node: HTMLElement, x: number) {
    const box = node.getBoundingClientRect()
    const width = Math.max(44, box.width * span)
    setSplit(Math.round(100 * fraction(0.5 + (x - box.left - box.width / 2) / width)))
  }

  const first = error ?? left
  return (
    <div class="inspect">
      <div class="photo-space" ref={host}>
        <div
          class={`photograph ${pair ? 'pair' : 'wipe'} ${zoom > 1 ? 'detail' : ''} ${probing || padded ? 'probing' : ''}`}
          style={{ ...bounds, aspectRatio: String(frame) }}
        >
          <div class="photo-half">
            <div class="crop" style={style}>
              <Photo
                frame={first}
                label={error ? `Absolute RGB difference times ${gain}` : leftLabel}
              />
              {probing && <span aria-hidden="true" class="pixel-marker" style={pixel.marker} />}
            </div>
            {(error || pair || split > 0) && (
              <span class="label label-left">{error ? `Difference ×${gain}` : leftLabel}</span>
            )}
          </div>
          {!error && (
            <>
              <div
                class="photo-half right"
                style={pair ? undefined : { clipPath: `inset(0 0 0 ${seam}%)` }}
              >
                <div class="crop" style={style}>
                  <Photo frame={right} label={rightLabel} />
                  {probing && <span aria-hidden="true" class="pixel-marker" style={pixel.marker} />}
                </div>
                {(pair || split < 100) && <span class="label label-right">{rightLabel}</span>}
              </div>
              {!pair && (
                <>
                  <span
                    class="seam"
                    aria-hidden="true"
                    data-thin={span < 0.04}
                    style={{ left: `${seam}%` }}
                  >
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
        {zoom > 1 && (
          <Overview
            hostRatio={ratio}
            visible={visible}
            frame={left}
            focus={focus}
            move={setFocus}
          />
        )}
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
              aria-label={z === 1 ? '1× · Fit image' : `${z}× · Magnify ${z} times`}
              aria-pressed={z === zoom}
              onClick={() => setZoom(z)}
            >
              {z}×
            </button>
          ))}
        </fieldset>
      </div>
      {zoom > 1 ? (
        <PixelProbe
          left={left}
          right={right}
          leftLabel={leftLabel}
          rightLabel={rightLabel}
          pixel={pixel}
          move={setFocus}
          active={probing}
          toggle={() => lens.setReading(!probing)}
        />
      ) : (
        <p class="caption">
          {error
            ? 'Black means identical. Brighter channels show larger errors.'
            : pair
              ? 'Both frames show the same area. Magnify to compare fine detail.'
              : 'Drag the divider or use its arrow keys to reveal either image.'}
        </p>
      )}
    </div>
  )
}
