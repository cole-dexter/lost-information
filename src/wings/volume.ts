/** Small perspective renderer shared by the last three installations. The data geometry
 * also drives the numeric views. This surface needs Canvas 2D only, even without WebGL. */
import type { XYZ } from '../mind/projection.ts'

export type { XYZ }
export const colors = {
  blue: '#72caff',
  ice: '#b5edff',
  gold: '#ffc17b',
  rose: '#ffacac',
  violet: '#bba2ff',
  mint: '#86e7c7',
  steel: '#6f99b4',
  white: '#ffffff',
}
export type Tone = keyof typeof colors
export type Bead = {
  at: XYZ
  color: Tone
  r: number
  a?: number
  key?: number
  label?: string
  pin?: boolean
  ring?: boolean
  spark?: boolean
}
export type Stroke = {
  points: XYZ[]
  color: Tone
  a: number
  width?: number
  dash?: boolean
  glow?: boolean
  flow?: boolean
}
export type Scene = { dots: Bead[]; lines: Stroke[]; pitch?: number; yaw?: number; scale?: number }
export type Camera = { yaw: number; pitch: number }
export type Hit = { x: number; y: number; id: number; r: number }
type Surface = CanvasRenderingContext2D

export function project({ yaw, pitch }: Camera) {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch)
  return ([x, y, z]: XYZ) => {
    const h = cy * z - sy * x
    const d = cp * h + sp * y
    const k = 4.8 / (4.8 - d)
    return { x: (cy * x + sy * z) * k, y: (sp * h - cp * y) * k, d, k }
  }
}

export function arc(a: XYZ, b: XYZ, bend: number): XYZ[] {
  return Array.from({ length: 25 }, (_, i) => {
    const t = i / 24,
      curve = 4 * t * (1 - t) * bend
    return [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t + curve,
      a[2] + (b[2] - a[2]) * t - curve * 0.49,
    ]
  })
}
export function ring(r: number, y: number): XYZ[] {
  return Array.from({ length: 129 }, (_, i) => [
    r * Math.cos((i * Math.PI) / 64),
    y,
    r * Math.sin((i * Math.PI) / 64),
  ])
}
export function pick(hits: Hit[], x: number, y: number) {
  let best = Infinity,
    key: number | undefined
  for (const hit of hits) {
    const dist = (x - hit.x) ** 2 + (y - hit.y) ** 2
    if (dist <= hit.r ** 2 && dist < best) {
      best = dist
      key = hit.id
    }
  }
  return key
}

const sprites = new Map<Tone, HTMLCanvasElement>()
function light(color: Tone) {
  const stored = sprites.get(color)
  if (stored) return stored
  const surface = document.createElement('canvas')
  const size = 96
  surface.width = surface.height = size * 2
  const ctx = surface.getContext('2d')
  if (ctx) {
    const radial = ctx.createRadialGradient(size, size, 0, size, size, size)
    for (const [r, a] of [
      [0, 'e8'],
      [0.04, 'cd'],
      [0.12, '76'],
      [0.28, '32'],
      [0.6, '0f'],
      [1, '00'],
    ] as const)
      radial.addColorStop(r, colors[color] + a)
    ctx.fillStyle = radial
    ctx.fillRect(0, 0, size * 2, size * 2)
    sprites.set(color, surface)
  }
  return surface
}
function glow(ctx: Surface, x: number, y: number, r: number, color: Tone, alpha: number) {
  ctx.globalAlpha = Math.min(1, alpha)
  ctx.drawImage(light(color), x - r, y - r, 2 * r, 2 * r)
}

// A deterministic, dim layer of atmosphere. Only the brighter glyphs are data.
const dust = Array.from({ length: 540 }, (_, i) => {
  const noise = (j: number) => {
    const n = Math.sin(j * 78.233 + 10.1) * 43758.5453
    return n - Math.floor(n)
  }
  return [noise(3 * i), noise(3 * i + 1), noise(3 * i + 2)]
})
export function draw(
  ctx: Surface,
  width: number,
  height: number,
  scene: Scene,
  camera: Camera,
  phase: number,
  motion: boolean,
) {
  const hits: Hit[] = []
  ctx.clearRect(0, 0, width, height)
  const turn = project({
    yaw: (scene.yaw ?? -0.25) + camera.yaw + Math.sin(phase * 0.31) * 0.071,
    pitch: (scene.pitch ?? 0.18) + camera.pitch + Math.sin(phase * 0.21) * 0.019,
  })
  const scale = (scene.scale ?? 1) * Math.min(width * 0.385, height * 0.557)
  const size = Math.min(1.25, Math.max(0.78, width / 650))
  const screen = (v: XYZ) => {
    const p = turn(v)
    return { ...p, x: width * 0.5 + p.x * scale, y: height * 0.5 + p.y * scale }
  }
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = '#69baff'
  for (const [u, v, g] of dust) {
    const edge = (1 - Math.abs(2 * u - 1)) * (1 - Math.abs(2 * v - 1))
    ctx.globalAlpha = Math.min(0.75, 0.75 * edge * g * g)
    ctx.fillRect(
      width * u + Math.sin(phase * 0.31 + v) * g * 5,
      height * v + Math.sin(phase * 0.3 + u) * g * 3,
      0.6 + g,
      0.6 + g,
    )
  }
  for (const path of scene.lines) {
    const coords = path.points.map(screen)
    if (coords.length < 2) continue
    ctx.beginPath()
    ctx.moveTo(coords[0].x, coords[0].y)
    for (let k = 1; k < coords.length; k++) ctx.lineTo(coords[k].x, coords[k].y)
    ctx.strokeStyle = colors[path.color]
    if (path.dash) ctx.setLineDash([3, 6])
    for (const multiplier of path.glow ? [10, 3, 1] : [1]) {
      ctx.lineWidth = (path.width ?? 1) * multiplier * size
      ctx.globalAlpha = path.a * (multiplier === 1 ? 1 : multiplier === 3 ? 0.15 : 0.043)
      ctx.stroke()
    }
    if (path.dash) ctx.setLineDash([])
    if (path.flow && motion) {
      const f = ((phase * 0.35) % 1) * (coords.length - 1),
        i = Math.floor(f)
      const a = coords[i],
        b = coords[i + 1] ?? a
      glow(ctx, a.x + (b.x - a.x) * (f - i), a.y + (b.y - a.y) * (f - i), 12, path.color, path.a)
    }
  }
  const beads = scene.dots
    .map((dot) => ({ ...screen(dot.at), dot }))
    .sort((a, b) => Number(!!a.dot.pin) - Number(!!b.dot.pin) || a.d - b.d)
  const tags: { label: string; x: number; y: number; r: number; color: Tone; pin: boolean }[] = []
  for (const { x, y, d, k, dot } of beads) {
    const radius = dot.r * k * size
    const color = dot.color
    const a = Math.min(1, (dot.a ?? 1) * Math.min(1, 0.93 + d * 0.2))
    if (dot.key !== undefined) hits.push({ x, y, r: Math.max(16, radius + 9), id: dot.key })
    if (dot.label) tags.push({ label: dot.label, x, y, r: radius, color, pin: !!dot.pin })
    if (radius <= 0) continue
    if (radius > 1.5 || dot.spark)
      glow(ctx, x, y, radius * (dot.spark ? 12 : 7), color, a * (dot.spark ? 0.95 : 0.48))
    if (dot.spark) glow(ctx, x, y, radius * 23, color, a * 0.28)
    // Keep the marked point legible even when many inputs project onto each other.
    if (dot.pin) {
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = '#0d1b2a'
      ctx.globalAlpha = 0.85
      ctx.beginPath()
      ctx.arc(x, y, radius + 8 * size, 0, 2 * Math.PI)
      ctx.fill()
    }
    ctx.globalAlpha = a
    ctx.fillStyle = colors[color]
    if (radius < 1.4) ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
    else {
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, 2 * Math.PI)
      ctx.fill()
      if (dot.ring || dot.pin) {
        ctx.strokeStyle = colors[color]
        ctx.lineWidth = 1
        ctx.globalAlpha = dot.pin ? 0.7 : a * 0.62
        ctx.beginPath()
        ctx.arc(x, y, radius + (dot.pin ? 7 : 4) * size, 0, 2 * Math.PI)
        ctx.stroke()
      }
      if (dot.spark) {
        ctx.globalAlpha = 0.9
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(x, y, radius * 0.45, 0, 2 * Math.PI)
        ctx.fill()
      }
    }
    if (dot.pin) ctx.globalCompositeOperation = 'lighter'
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.font = `400 ${width < 480 ? 11 : 12}px Plex, monospace`
  ctx.textBaseline = 'middle'
  const occupied: { l: number; r: number; t: number; b: number }[] = []
  for (const point of tags.sort((a, b) => Number(b.pin) - Number(a.pin))) {
    const { x, y, r, color, label } = point
    const w = ctx.measureText(label).width + 14,
      h = 23,
      space = 13 + r
    const options = [
      [x + space, y - h / 2],
      [x - w - space, y - h / 2],
      [x - w / 2, y - space - h],
      [x - w / 2, y + space],
      [x + space, y - space - h],
      [x - w - space, y + space],
      [x - w - space, y - space - h],
      [x + space, y + space],
    ]
    for (let [l, t] of options) {
      if (point.pin) {
        l = Math.max(4, Math.min(width - w - 4, l))
        t = Math.max(4, Math.min(height - h - 4, t))
      }
      if (
        l < 2 ||
        l + w > width - 2 ||
        t < 2 ||
        t + h > height - 2 ||
        occupied.some((q) => l + w + 4 > q.l && l < q.r + 4 && t + h + 4 > q.t && t < q.b + 4) ||
        beads.some(
          (q) => q.dot.ring && q.x > l - 8 && q.x < l + w + 8 && q.y > t - 8 && q.y < t + h + 8,
        )
      )
        continue
      occupied.push({ l, r: l + w, t, b: t + h })
      ctx.globalAlpha = 1
      ctx.strokeStyle = `${colors[color]}85`
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(l + w * 0.5, t + h * 0.5)
      ctx.stroke()
      ctx.fillStyle = '#07111ee8'
      ctx.fillRect(l, t, w, h)
      ctx.fillStyle = colors[color]
      ctx.fillText(label, l + 7, t + h * 0.5 + 1)
      break
    }
  }
  ctx.restore()
  return hits
}
