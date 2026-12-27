import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Icon } from '../ui/common.tsx'
import { type Camera, draw, type Hit, pick, type Scene } from './volume.ts'
import './spatial.css'

type Props = {
  scene: Scene
  motion: boolean
  label: string
  description: string
  onPick?: (value: number) => void
}
const bound = (n: number, max: number) => Math.max(-max, Math.min(max, n))
const initial: Camera = { yaw: 0, pitch: 0 }

export function Spatial({ scene, motion, label, description, onPick }: Props) {
  const id = useId()
  const node = useRef<HTMLCanvasElement>(null)
  const drag = useRef<(Camera & { id: number; x: number; y: number; moved: boolean }) | null>(null)
  const [camera, setAngle] = useState(initial)
  const [missing, setMissing] = useState(false)
  const hits = useRef<Hit[]>([])
  const latest = useRef({ camera, scene, motion })
  latest.current = { camera, scene, motion }
  const invalidate = useRef<() => void>(() => {})
  const rotate = (yaw: number, pitch: number) =>
    setAngle({ yaw: bound(yaw, Math.PI), pitch: bound(pitch, 0.9) })

  useLayoutEffect(() => {
    const canvas = node.current
    if (!canvas) return
    const surface = canvas.getContext('2d')
    if (!surface) {
      setMissing(true)
      return
    }
    const ctx = surface
    let width = 1,
      height = 1,
      frame = 0,
      visible = true,
      last = 0,
      time = 0,
      wait = 1000 / 24,
      dirty = true
    const schedule = () => {
      if (!frame && !document.hidden && (dirty || (visible && latest.current.motion)))
        frame = requestAnimationFrame(render)
    }
    function render(now: number) {
      frame = 0
      if (document.hidden || (!visible && !dirty)) return
      const { motion, scene, camera } = latest.current
      if (now - last >= wait - 1 || dirty) {
        if (motion) time += Math.max(0, Math.min(70, now - last)) / 1000
        else time = 0
        const start = performance.now()
        hits.current = draw(ctx, width, height, scene, camera, time, motion)
        wait = Math.min(110, Math.max(1000 / 24, (performance.now() - start) * 2.1))
        last = now
        dirty = false
      }
      schedule()
    }
    const paint = () => {
      dirty = true
      schedule()
    }
    // A resize notification runs after animation frames. Clearing the backing store
    // and deferring its redraw by a frame would flash an empty exhibit, even at rest.
    const size = () => {
      const w = Math.max(canvas.clientWidth, 1)
      const h = Math.max(canvas.clientHeight, 1)
      const ratio = Math.min(2, devicePixelRatio || 1, Math.sqrt(1400000 / (w * h)))
      const pw = Math.round(w * ratio),
        ph = Math.round(h * ratio)
      if (canvas.width === pw && canvas.height === ph && width === w && height === h) return
      width = w
      height = h
      if (canvas.width !== pw) canvas.width = pw
      if (canvas.height !== ph) canvas.height = ph
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
      cancelAnimationFrame(frame)
      dirty = true
      render(performance.now())
    }
    const resize = new ResizeObserver(size)
    resize.observe(canvas)
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      paint()
    })
    intersection.observe(canvas)
    document.addEventListener('visibilitychange', paint)
    document.fonts.addEventListener('loadingdone', paint)
    invalidate.current = paint
    size()
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', paint)
      document.fonts.removeEventListener('loadingdone', paint)
      resize.disconnect()
      intersection.disconnect()
    }
  }, [])
  useLayoutEffect(() => {
    invalidate.current()
  }, [scene, camera, motion])

  const turned = camera.yaw !== 0 || camera.pitch !== 0
  return (
    <div class="orbit">
      <span class="sr-only" id={id}>
        {description} Drag or press the arrow keys to turn. Home resets the angle. Numeric values
        follow.
      </span>
      {missing ? (
        <p class="hint">The spatial view needs Canvas 2D. All measurements follow.</p>
      ) : (
        <>
          <canvas role="img" aria-label={description} ref={node} class="volume" />
          <div
            class="orbit-input"
            tabIndex={0}
            role="slider"
            aria-label={`Rotate ${label}`}
            aria-describedby={id}
            aria-valuenow={Math.round((camera.yaw * 180) / Math.PI)}
            aria-valuemin={-180}
            aria-valuemax={180}
            aria-valuetext={`${Math.round((camera.yaw * 180) / Math.PI)} degrees rotation, ${Math.round((camera.pitch * 180) / Math.PI)} degrees tilt`}
            onKeyDown={(e) => {
              if (
                !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)
              )
                return
              e.preventDefault()
              if (e.key === 'Home') setAngle(initial)
              else if (e.key === 'End') rotate(Math.PI, 0)
              else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
                rotate(
                  camera.yaw + ((e.key === 'ArrowRight' ? 1 : -1) * Math.PI) / 18,
                  camera.pitch,
                )
              else rotate(camera.yaw, camera.pitch + (e.key === 'ArrowUp' ? 1 : -1) * 0.1)
            }}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = {
                x: e.clientX,
                y: e.clientY,
                id: e.pointerId,
                moved: false,
                ...camera,
              }
            }}
            onPointerMove={(e) => {
              const start = drag.current
              if (!start || start.id !== e.pointerId) return
              const dx = e.clientX - start.x,
                dy = e.clientY - start.y
              if (!start.moved && Math.hypot(dx, dy) < 5) return
              if (e.pointerType === 'touch' && !start.moved && Math.abs(dy) > Math.abs(dx)) return
              start.moved = true
              rotate(start.yaw + dx * 0.009, start.pitch + dy * 0.006)
            }}
            onTouchMove={(e) => {
              const start = drag.current
              if (!start || e.touches.length !== 1 || !e.cancelable) return
              const touch = e.touches[0]
              if (Math.abs(touch.clientX - start.x) > Math.abs(touch.clientY - start.y))
                e.preventDefault()
            }}
            onPointerUp={(e) => {
              const start = drag.current
              if (!start || start.id !== e.pointerId || start.moved || !onPick) return
              const box = e.currentTarget.getBoundingClientRect()
              const key = pick(hits.current, e.clientX - box.left, e.clientY - box.top)
              if (key !== undefined) onPick(key)
            }}
            onLostPointerCapture={() => {
              drag.current = null
            }}
          />
          <div class="orbit-hint">
            {turned ? (
              <button type="button" class="text-action" onClick={() => setAngle(initial)}>
                <Icon id="reset" size={16} />
                Reset view
              </button>
            ) : (
              <span>
                <Icon id="drag" size={18} />
                Drag to rotate{onPick ? ' · Tap a point' : ''}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  )
}
