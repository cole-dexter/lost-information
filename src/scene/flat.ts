import { random, type SceneState, type Sculpture, scaleOf } from './plate.ts'

/** Static, seeded Canvas 2D rendering when WebGL is disabled or a context is lost. */
export function createFlat(canvas: HTMLCanvasElement, initial: SceneState): Sculpture {
  let state = initial
  const ctx = canvas.getContext('2d')
  function draw() {
    if (!ctx) return
    const { plate, butterfly, hero, packed, ratio, yaw, pitch } = state
    const rng = random(34522)
    const dpr = Math.min(1.5, devicePixelRatio)
    const w = Math.round(canvas.clientWidth * dpr)
    canvas.width = w
    const h = Math.round(canvas.clientHeight * dpr)
    canvas.height = h
    const unit = Math.min(w / (hero ? 4.72 : 4.22), h / 3.05)
    const [pw, ph] = scaleOf(plate, butterfly).map((x) => x * unit)
    const pixels = plate.getContext('2d')?.getImageData(0, 0, plate.width, plate.height).data
    if (!pixels) return
    ctx.clearRect(0, 0, w, h)
    ctx.save()
    ctx.translate(w / 2, h / 2)
    ctx.rotate((butterfly ? -0.2 : 0) + yaw * 0.26)
    ctx.scale(Math.cos(0.23 - yaw), Math.cos(pitch))
    if (!packed) {
      ctx.drawImage(plate, -pw / 2, -ph / 2, pw, ph)
      if (hero && butterfly) {
        const fade = ctx.createLinearGradient(0.06 * pw, 0, 0.37 * pw, 0)
        fade.addColorStop(0, 'transparent')
        fade.addColorStop(1, '#fff')
        ctx.globalCompositeOperation = 'destination-out'
        ctx.fillStyle = fade
        ctx.fillRect(0.06 * pw, -ph / 2, 0.45 * pw, ph)
        ctx.globalCompositeOperation = 'source-over'
      }
    }
    const radius = (0.075 + 0.62 * Math.cbrt(ratio)) * unit
    for (let i = 0; i < 21000; i++) {
      const a = rng(),
        b = rng()
      const index = 4 * (Math.floor(a * plate.width) + Math.floor(b * plate.height) * plate.width)
      if (pixels[index + 3] < 120) continue
      let x = (a - 0.5) * pw,
        y = (b - 0.5) * ph
      if (packed) {
        const angle = rng() * Math.PI * 2,
          r = radius * Math.sqrt(rng())
        x = Math.cos(angle) * r
        y = Math.sin(angle) * r
      } else {
        if (!hero || a < 0.53 || !butterfly) continue
        const drag = (a - 0.51) * pw
        x += rng() ** 3 * drag
        y += (rng() - 0.5) * rng() * drag * 1.6
      }
      ctx.globalAlpha = 0.32 + 0.64 * rng()
      ctx.fillStyle =
        i % 7 === 0 ? '#ade9fa' : `rgb(${pixels[index]} ${pixels[index + 1]} ${pixels[index + 2]})`
      const size = Math.max(1, unit * (0.005 + 0.026 * rng() ** 3))
      ctx.fillRect(x, y, size, size)
    }
    ctx.restore()
  }
  const observer = new ResizeObserver(draw)
  observer.observe(canvas)
  draw()
  return {
    update(next) {
      state = next
      draw()
    },
    destroy() {
      observer.disconnect()
    },
  }
}
