import {
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderer,
} from 'three'
import { coreRadius, random, type SceneState, type Sculpture, scaleOf } from './plate.ts'
import { adaptiveQuality } from './quality.ts'
import * as shaders from './shaders.ts'

function samples(plate: HTMLCanvasElement, count: number) {
  const positions: number[] = [],
    seeds: number[] = [],
    colors: number[] = []
  const { width, height } = plate
  const pixels = plate.getContext('2d')?.getImageData(0, 0, width, height).data
  if (!pixels) throw new Error('Missing plate')
  const rand = random(917)
  for (let i = 0; i < count * 8 && positions.length < count * 3; i++) {
    const u = rand(),
      v = rand()
    const j = 4 * (Math.floor(u * width) + Math.floor(v * height) * width)
    if (pixels[j + 3] < 120) continue
    positions.push(u, 1 - v, 0)
    seeds.push(rand(), rand(), rand())
    colors.push(pixels[j] / 255, pixels[j + 1] / 255, pixels[j + 2] / 255)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('seed', new Float32BufferAttribute(seeds, 3))
  geometry.setAttribute('sampleColor', new Float32BufferAttribute(colors, 3))
  return geometry
}

function dust(count: number) {
  const geometry = new BufferGeometry()
  const rand = random(219)
  const positions: number[] = [],
    seeds: number[] = []
  for (let i = 0; i < count; i++) {
    positions.push((rand() - 0.5) * 7, (rand() - 0.5) * 4.8, rand() * 4 - 2.2)
    seeds.push(rand(), rand(), rand())
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('seed', new Float32BufferAttribute(seeds, 3))
  return geometry
}

export function createScene(
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
  initial: SceneState,
  onReady: () => void,
): Sculpture {
  const small =
    window.matchMedia('(max-width: 800px)').matches || navigator.hardwareConcurrency <= 4
  const renderer = new WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  })
  renderer.setClearColor(0, 0)
  const scene = new Scene()
  const camera = new PerspectiveCamera(34, 1, 0.1, 20)
  camera.position.z = 6
  let state = initial
  let texture = new CanvasTexture(state.plate)
  const count = small ? 13800 : 28500
  const quality = adaptiveQuality()
  const uniforms = {
    uTime: { value: 0 },
    uHero: { value: Number(state.hero) },
    uWing: { value: Number(state.butterfly) },
    uPlate: { value: texture },
    uPacked: { value: Number(state.packed) },
    uRadius: { value: coreRadius(state.ratio) },
    uSize: { value: new Vector2(...scaleOf(state.plate, state.butterfly)) },
    uScale: { value: 500 },
    uPointGain: { value: 1 },
  }
  function material(vertexShader: string, fragmentShader: string) {
    const mat = new ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      side: DoubleSide,
      depthWrite: false,
      depthTest: false,
    })
    mat.forceSinglePass = true
    return mat
  }
  const group = new Group()
  const surface = new Mesh(
    new PlaneGeometry(1, 1, 110, 32),
    material(shaders.surfaceVertex, shaders.surfaceFragment),
  )
  const particles = new Points(
    samples(state.plate, count),
    material(shaders.particleVertex, shaders.particleFragment),
  )
  const field = new Points(
    dust(small ? 450 : 1060),
    material(shaders.dustVertex, shaders.dustFragment),
  )
  particles.frustumCulled = surface.frustumCulled = field.frustumCulled = false
  particles.renderOrder = 2
  surface.renderOrder = 1
  scene.add(field, group)
  group.add(surface, particles)

  let frame = 0,
    previous = 0,
    spent = 0
  let active = true,
    disposed = false,
    ready = false
  let yaw = state.yaw,
    pitch = state.pitch
  function draw(now: number) {
    frame = 0
    if (disposed || !active || document.hidden) return
    if (previous && now - previous < 30 && state.motion) {
      queue()
      return
    }
    const dt = previous ? Math.min((now - previous) / 1000, 0.1) : 1 / 30
    if (previous && state.motion && quality.observe(now - previous)) resize()
    previous = now
    if (state.motion) spent += dt
    const lerp = (from: number, to: number, speed: number) =>
      state.motion ? from + (to - from) * (1 - Math.exp(-speed * dt)) : to
    yaw = lerp(yaw, state.yaw, 9)
    pitch = lerp(pitch, state.pitch, 9)
    uniforms.uTime.value = spent
    uniforms.uPacked.value = lerp(uniforms.uPacked.value, Number(state.packed), 4)
    uniforms.uRadius.value = lerp(uniforms.uRadius.value, coreRadius(state.ratio), 4)
    uniforms.uHero.value = lerp(uniforms.uHero.value, Number(state.hero), 4)
    surface.visible = uniforms.uPacked.value < 0.39
    particles.visible = state.hero || uniforms.uPacked.value > 0.001
    const wing = Number(state.butterfly)
    group.rotation.set(
      -0.16 * wing + pitch + 0.035 * Math.cos(0.59 * spent),
      -0.21 * wing + yaw + 0.042 * Math.sin(0.38 * spent),
      0.16 * wing + 0.04 * uniforms.uHero.value + 0.018 * Math.sin(0.61 * spent),
    )
    group.position.y = -0.043 * wing + 0.027 * Math.sin(0.78 * spent)
    renderer.render(scene, camera)
    if (!ready) {
      ready = true
      onReady()
    }
    if (state.motion) queue()
  }
  function queue() {
    if (!frame && !disposed && active && !document.hidden) frame = requestAnimationFrame(draw)
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    camera.aspect = w / h
    const extent = Math.max(3.05, (state.hero ? 4.72 : 4.22) / camera.aspect)
    camera.fov = (Math.atan(extent / 12) * 360) / Math.PI
    camera.updateProjectionMatrix()
    const { pixels, points } = quality.current(state.motion)
    const ratio = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75)
    const max = Math.min(ratio, Math.sqrt(2_400_000 / (w * h)))
    const resolution = Math.min(max, Math.max(0.65, max * pixels))
    for (const cloud of [particles, field]) {
      const available = cloud.geometry.getAttribute('position').count
      cloud.geometry.setDrawRange(0, Math.floor(available * points))
    }
    uniforms.uPointGain.value = Math.min(1.4, 1 / Math.sqrt(points))
    renderer.setPixelRatio(resolution)
    renderer.setSize(w, h, false)
    uniforms.uScale.value = (6 * h * resolution) / extent
    queue()
  }
  const observer = new ResizeObserver(resize)
  const visibility = new IntersectionObserver(([entry]) => {
    active = entry.isIntersecting
    previous = 0
    queue()
  })
  const resume = () => {
    previous = 0
    queue()
  }
  document.addEventListener('visibilitychange', resume)
  observer.observe(canvas)
  visibility.observe(canvas)
  resize()
  return {
    update(next) {
      const changed = next.plate !== state.plate
      if (changed) {
        texture.dispose()
        texture = new CanvasTexture(next.plate)
        uniforms.uPlate.value = texture
        uniforms.uWing.value = Number(next.butterfly)
        uniforms.uSize.value.set(...scaleOf(next.plate, next.butterfly))
        particles.geometry.dispose()
        particles.geometry = samples(next.plate, count)
      }
      const relayout = next.hero !== state.hero || next.motion !== state.motion
      if (relayout) previous = 0
      state = next
      if (relayout || changed) resize()
      queue()
    },
    destroy() {
      disposed = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      visibility.disconnect()
      document.removeEventListener('visibilitychange', resume)
      for (const object of [surface, particles, field]) {
        object.geometry.dispose()
        object.material.dispose()
      }
      texture.dispose()
      renderer.dispose()
    },
  }
}
