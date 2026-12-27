import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks'
import { fractionBytes, type Raster } from '../codec/pixels.ts'
import { createFlat } from '../scene/flat.ts'
import { makePlate, type Sculpture as Scene, type SceneState } from '../scene/plate.ts'
import { Icon } from './common.tsx'

type Props = {
  image: Raster
  butterfly: boolean
  hero?: boolean
  motion: boolean
  subject?: string
  packed?: boolean
  payload?: number
}

const limit = (n: number) => Math.max(-1, Math.min(1, n))

export function Sculpture({
  image,
  butterfly,
  hero = false,
  motion,
  subject,
  packed = false,
  payload,
}: Props) {
  const description = useId()
  const wrap = useRef<HTMLDivElement>(null)
  const view = useRef<Scene | undefined>(undefined)
  const [engine, setEngine] = useState<'flat' | 'webgl' | 'loading'>('loading')
  const [angle, setAngle] = useState({ yaw: 0, pitch: 0 })
  const drag = useRef<{ x: number; y: number; id: number; yaw: number; pitch: number } | null>(null)
  const plate = useMemo(() => makePlate(image, butterfly), [image, butterfly])
  const ratio = fractionBytes(payload ?? image.rgb.length, image.rgb.length)
  const latest = useRef<SceneState>({ plate, butterfly, hero, motion, packed, ratio, ...angle })
  latest.current = { plate, butterfly, hero, motion, packed, ratio, ...angle }
  useEffect(() => {
    const host = wrap.current
    if (!host) return
    let disposed = false
    const flat = document.createElement('canvas')
    const canvas = document.createElement('canvas')
    const fallback = () => {
      if (disposed) return
      view.current?.destroy()
      host.replaceChildren(flat)
      view.current = createFlat(flat, latest.current)
      setEngine('flat')
    }
    const lost = (e: Event) => {
      e.preventDefault()
      fallback()
    }
    canvas.addEventListener('webglcontextlost', lost)
    fallback()
    const ctx = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      // All three transparent layers are drawn in order without depth tests.
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    })
    if (ctx) {
      void import('../scene/webgl.ts')
        .then(({ createScene }) => {
          if (disposed || ctx.isContextLost()) return
          view.current?.destroy()
          host.append(canvas)
          view.current = createScene(canvas, ctx, latest.current, () => {
            if (!disposed && !ctx.isContextLost()) {
              flat.remove()
              setEngine('webgl')
            }
          })
        })
        .catch(fallback)
    }
    return () => {
      disposed = true
      canvas.removeEventListener('webglcontextlost', lost)
      view.current?.destroy()
      view.current = undefined
      ctx?.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [])
  useEffect(() => {
    view.current?.update(latest.current)
  }, [plate, butterfly, hero, motion, packed, ratio, angle])

  function rotate(yaw: number, pitch: number) {
    setAngle({ yaw: limit(yaw), pitch: limit(pitch * 2) / 2 })
  }

  return (
    <div
      class={`sculpture ${hero ? 'hero-sculpture' : ''} ${packed ? 'packed' : ''}`}
      data-render={engine}
    >
      <span class="sr-only" id={description}>
        {subject
          ? `${subject} ${packed ? 'has folded into a sphere sized by the packet.' : 'floats above a pool of light.'}`
          : hero
            ? 'A luminous blue butterfly hangs in darkness. Its right wing scatters into individual pixels.'
            : packed
              ? 'The photograph has folded into a sphere of pixels. Smaller packets produce smaller cores.'
              : butterfly
                ? 'A blue butterfly floats above a pool of light.'
                : 'Your photograph floats above a pool of light.'}{' '}
        Drag or use the arrow keys to rotate. Home returns to the starting angle.
      </span>
      <div class="glow" aria-hidden="true" />
      <div class="pool" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div class="canvas-wrap" aria-hidden="true" ref={wrap} />
      <div
        class="turntable"
        role="slider"
        tabIndex={0}
        aria-label="Rotate sculpture"
        aria-describedby={description}
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={Math.round(angle.yaw * 100)}
        aria-valuetext={`${Math.round(angle.yaw * 57)} degrees`}
        onKeyDown={(e) => {
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key))
            return
          e.preventDefault()
          e.stopPropagation()
          if (e.key === 'Home') rotate(0, 0)
          else if (e.key === 'End') rotate(1, 0)
          else
            rotate(
              angle.yaw + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 0.1 : -0.1),
              angle.pitch,
            )
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, ...angle }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const start = drag.current
          if (!start || start.id !== e.pointerId) return
          const dx = e.clientX - start.x
          const dy = e.clientY - start.y
          if (e.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) return
          rotate(start.yaw + dx * 0.004, start.pitch + dy * 0.003)
        }}
        onTouchMove={(e) => {
          // Chromium can consume the tap after a quick swipe to stop a fling.
          // Claim only the horizontal gesture. Let vertical scrolling continue.
          const start = drag.current
          if (!start || e.touches.length !== 1 || !e.cancelable) return
          const finger = e.touches[0]
          if (Math.abs(finger.clientX - start.x) > Math.abs(finger.clientY - start.y))
            e.preventDefault()
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
      />
      <div class="turn-hint">
        {angle.yaw !== 0 || angle.pitch !== 0 ? (
          <button type="button" onClick={() => rotate(0, 0)}>
            <Icon id="reset" size={16} />
            Reset view
          </button>
        ) : (
          <span>
            <Icon id="drag" size={21} />
            Drag to rotate
          </span>
        )}
      </div>
    </div>
  )
}
