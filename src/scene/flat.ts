import { coreRadius, random, type SceneState, type Sculpture, scaleOf } from './plate.ts'

/** Static, seeded Canvas 2D rendering when WebGL is disabled or a context is lost. */
export function createFlat(canvas: HTMLCanvasElement, initial: SceneState): Sculpture {
  let state = initial
  const ctx = canvas.getContext('2d')
  function pose() {
    // Reuse the painted bitmap during drags, especially on touch devices.
    const { yaw, pitch } = state
    const width = Math.cos(0.23 - yaw) / Math.cos(0.23)
    canvas.style.transform =
      yaw || pitch ? `rotate(${yaw * 0.26}rad) scale(${width}, ${Math.cos(pitch)})` : ''
  }
  function draw(resizeOnly = false) {
    if (!ctx || !canvas.clientWidth || !canvas.clientHeight) return
    const { plate, butterfly, hero, packed, ratio } = state
    const rng = random(34522)
    const dpr = Math.min(
      1.5,
      devicePixelRatio,
      Math.sqrt(2_400_000 / (canvas.clientWidth * canvas.clientHeight)),
    )
    const w = Math.floor(canvas.clientWidth * dpr)
    const h = Math.floor(canvas.clientHeight * dpr)
    if (resizeOnly && canvas.width === w && canvas.height === h) return
    canvas.width = w
    canvas.height = h
    const unit = Math.min(w / (hero ? 4.72 : 4.22), h / 3.05)
    const [pw, ph] = scaleOf(plate, butterfly).map((x) => x * unit)
    ctx.clearRect(0, 0, w, h)
    ctx.save()
    ctx.translate(w / 2, h / 2)
    ctx.rotate(butterfly ? -0.2 : 0)
    ctx.scale(Math.cos(0.23), 1)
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
    if (!packed && (!hero || !butterfly)) {
      ctx.restore()
      return
    }
    const pixels = plate.getContext('2d')?.getImageData(0, 0, plate.width, plate.height).data
    if (!pixels) {
      ctx.restore()
      return
    }
    const radius = coreRadius(ratio) * unit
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
        if (a < 0.53) continue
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
  const observer = new ResizeObserver(() => draw(true))
  observer.observe(canvas)
  draw()
  pose()
  return {
    update(next) {
      const changed =
        state.plate !== next.plate ||
        state.hero !== next.hero ||
        state.packed !== next.packed ||
        (next.packed && state.ratio !== next.ratio)
      state = next
      if (changed) draw()
      pose()
    },
    destroy() {
      observer.disconnect()
    },
  }
}
