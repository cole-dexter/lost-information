import { type Raster, rgba } from '../codec/pixels.ts'

/** Display-only silhouette traced on an 896 x 672 preview of the CC0 photograph.
 * No mask, lighting or disintegration effects ever enter a codec or metric. */
const outline = `
M 430 240 Q 436 238 438 226 L435 222 Q437 215 434 215
Q 428 209 437 206 L442 204 L444 197 L447 203 Q458 204 459 214
L456 219 L456 226 L462 235
C513 208 597 195 663 204 C712 210 748 226 781 256
Q806 278 803 300 Q802 309 790 312 Q786 323 776 325
Q768 335 750 340 Q741 341 735 353 L716 363 L704 377
Q697 394 692 385 L686 365 L671 352 L684 388 Q687 394 676 398
L668 408 L651 420 L646 428 Q645 446 637 449 L622 462
Q619 481 612 484 L594 493 Q590 513 583 516 L566 525
Q558 526 551 542 L546 545 Q532 539 515 544
Q503 547 497 539 L485 520 L474 503 L454 479
Q465 469 454 433 L452 396 L455 356 Q444 362 439 357
L441 395 Q442 463 414 508 L399 535 Q394 543 377 539
L354 544 L346 538 Q340 521 325 519 Q313 517 309 500
L297 486 L284 482 L279 468 Q272 453 255 447 L249 436
L245 424 L227 414 Q211 394 197 390 Q187 386 184 373
Q180 363 166 359 L152 350 Q146 342 133 340 L110 328
L101 319 Q82 308 85 292 Q84 268 121 246
Q166 216 220 206 C271 195 370 210 430 240 Z`

export function makePlate(frame: Raster, butterfly: boolean) {
  const raw = document.createElement('canvas')
  raw.width = frame.width
  raw.height = frame.height
  const ctx = raw.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable.')
  ctx.putImageData(new ImageData(rgba(frame), frame.width, frame.height), 0, 0)
  if (!butterfly) return raw

  const plate = document.createElement('canvas')
  plate.width = frame.width
  plate.height = frame.height
  const cut = plate.getContext('2d', { willReadFrequently: true })
  if (!cut) throw new Error('Canvas is unavailable.')
  cut.scale(frame.width / 896, frame.height / 672)
  cut.save()
  cut.clip(new Path2D(outline))
  cut.drawImage(raw, 0, 0, 896, 672)
  cut.restore()
  // Thin structures need a little light against the dark gallery.
  cut.strokeStyle = 'rgba(180,217,229,.75)'
  cut.lineWidth = 1.35
  cut.lineCap = 'round'
  cut.stroke(new Path2D('M442 207 C429 164 410 130 399 104 M449 207 C462 174 503 142 517 120'))
  cut.strokeStyle = 'rgba(136,193,220,.56)'
  cut.lineWidth = 1.05
  cut.stroke(new Path2D(outline))
  return plate
}

export function random(seed: number) {
  let x = seed
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0
    return x / 4294967296
  }
}

export function scaleOf(plate: HTMLCanvasElement, butterfly: boolean): [number, number] {
  if (butterfly) return [4.12, 3.09]
  const s = Math.min(3.2 / plate.width, 2.45 / plate.height)
  return [s * plate.width, s * plate.height]
}

export type SceneState = {
  plate: HTMLCanvasElement
  butterfly: boolean
  hero: boolean
  motion: boolean
  packed: boolean
  ratio: number
  yaw: number
  pitch: number
}
export type Sculpture = {
  update: (next: SceneState) => void
  destroy: () => void
}

export function coreRadius(ratio: number) {
  // A bounded artistic size cue. A positive floor keeps small packets visible.
  return 0.075 + 0.62 * Math.cbrt(ratio)
}
