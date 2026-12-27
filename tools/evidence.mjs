// Collect deterministic stationary views and an optional local performance sample.
// The instrumentation exists only in this Playwright script, never in the app.
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { preview } from 'vite'
import { measureRooms, rooms } from './visit.mjs'

const base = 'http://127.0.0.1:4322'
const out = new URL('../docs/screens/', import.meta.url)
const server = await preview({ preview: { host: '127.0.0.1', port: 4322, strictPort: true } })
const profile = process.argv.includes('--profile')
const errors = []
const browsers = []
const desktop = { width: 1440, height: 900 }
const phone = { width: 390, height: 844 }
const tablet = { width: 820, height: 1180 }

async function engine(flat = false) {
  const browser = await chromium.launch({
    args: [flat ? '--disable-webgl' : '--enable-unsafe-swiftshader'],
  })
  browsers.push(browser)
  return browser
}

async function open(browser, viewport) {
  const mobile = viewport.width < 1000
  const page = await browser.newPage({
    viewport,
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: 1,
    locale: 'en-US',
    reducedMotion: 'reduce',
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 360))
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  return page
}

async function capture(browser, route, viewport, name, buttons = [], flat = false) {
  const page = await open(browser, viewport)
  try {
    await page.goto(`${base}/#${route}`)
    if (route !== 'foyer') await page.locator('.packet-size strong').waitFor()
    for (const action of buttons) {
      if (typeof action === 'function') await action(page)
      else await page.getByRole('button', { name: action, exact: true }).click()
    }
    if (route !== 'foyer') await page.locator('.packet-size strong').waitFor()
    if (route === 'foyer' || route === 'lossless')
      await page.locator(`[data-render=${flat ? 'flat' : 'webgl'}]`).waitFor()
    await page.evaluate(() => document.fonts.ready)
    // Allow ResizeObserver and the stationary WebGL pass to complete.
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))),
        ),
    )
    await page.screenshot({
      path: fileURLToPath(new URL(`${name}.jpg`, out)),
      fullPage: true,
      type: 'jpeg',
      quality: 90,
    })
    console.log(`Captured ${name}.jpg at ${viewport.width} × ${viewport.height}`)
  } finally {
    await page.close()
  }
}

async function measure(browser) {
  const page = await open(browser, desktop)
  await page.addInitScript(() => {
    const metrics = { readyMs: 0, clears: 0, maxPoints: 0, counts: [] }
    window.museumProbe = metrics
    const observer = new MutationObserver(() => {
      if (document.querySelector('[data-render=webgl]')) {
        metrics.readyMs = performance.now()
        observer.disconnect()
      }
    })
    observer.observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-render'],
    })
    const gl = WebGL2RenderingContext.prototype
    const clear = gl.clear
    const draw = gl.drawArrays
    gl.clear = function (...args) {
      metrics.clears++
      return clear.apply(this, args)
    }
    gl.drawArrays = function (mode, first, count) {
      if (mode === this.POINTS) {
        metrics.maxPoints = Math.max(metrics.maxPoints, count)
        if (count > 1060) metrics.counts.push(count)
      }
      return draw.call(this, mode, first, count)
    }
  })
  await page.goto(base)
  await page.locator('[data-render=webgl]').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
  const start = await page.evaluate(() => {
    const items = ['navigation', 'resource'].flatMap((type) => performance.getEntriesByType(type))
    const gl = document.querySelector('.canvas-wrap canvas').getContext('webgl2')
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const { antialias, depth, stencil } = gl.getContextAttributes()
    return {
      readyMs: Math.round(window.museumProbe.readyMs),
      firstContentfulPaintMs: Math.round(
        performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0,
      ),
      encodedBodyBytes: items.reduce((n, x) => n + x.encodedBodySize, 0),
      transferBytes: items.reduce((n, x) => n + x.transferSize, 0),
      renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unavailable',
      buffers: { antialias, depth, stencil },
      requests: items.map((x) => ({
        file: new URL(x.name).pathname,
        bodyBytes: x.encodedBodySize,
      })),
    }
  })
  await page.getByRole('button', { name: 'Enable motion' }).click()
  await page.waitForTimeout(1800)
  const frames = await page.evaluate(async () => {
    const probe = window.museumProbe
    // The Three.js renderer performs one clear per presented scene.
    const first = probe.clears
    const from = probe.counts.length
    const time = performance.now()
    await new Promise((done) => setTimeout(done, 6000))
    const elapsedMs = Math.round(performance.now() - time)
    const renders = probe.clears - first
    const { width, height } = document.querySelector('.canvas-wrap canvas')
    return {
      elapsedMs,
      renders,
      rendersPerSecond: Math.round((10000 * renders) / elapsedMs) / 10,
      buffer: [width, height],
      maxPointsPerDraw: probe.maxPoints,
      animatedParticleCounts: [...new Set(probe.counts.slice(from))],
    }
  })
  await page.getByRole('button', { name: 'Pause motion' }).click()
  await page.waitForTimeout(300)
  const paused = await page.evaluate(async () => {
    const first = window.museumProbe.clears
    await new Promise((done) => setTimeout(done, 1000))
    return window.museumProbe.clears - first
  })
  if (paused !== 0 || frames.renders === 0 || !start.readyMs)
    throw new Error('Unexpected scene scheduling')
  const result = {
    browser: `Chromium ${browser.version()}`,
    node: process.version,
    viewport: desktop,
    dpr: 1,
    ...start,
    ...frames,
    pausedRendersInOneSecond: paused,
    rooms: await measureRooms({ browser, base, open, desktop }),
  }
  console.log(result)
  await writeFile(
    new URL('../docs/performance.json', import.meta.url),
    `${JSON.stringify(result, null, 2)}\n`,
  )
  await page.close()
}

try {
  const browser = await engine()
  if (profile) await measure(browser)
  else {
    await mkdir(out, { recursive: true })
    await capture(browser, 'foyer', desktop, 'entrance')
    await capture(browser, 'foyer', phone, 'phone')
    await capture(browser, 'lossless', desktop, 'packed', ['Packed'])
    await capture(browser, 'lossy', desktop, 'jpeg', ['4× · Magnify 4 times'])
    await capture(browser, 'lossy', desktop, 'difference', ['Difference'])
    await capture(browser, 'learned', tablet, 'tablet')
    await capture(browser, 'generative', desktop, 'diffusion')
    await capture(browser, 'generative', desktop, 'seeds', [
      async (page) => {
        await page.getByRole('combobox', { name: 'Compare with' }).selectOption('1')
        await page.getByRole('img', { name: 'Seed 83', exact: true }).waitFor()
        await page.getByRole('button', { name: 'Read RGB' }).click()
      },
    ])
    await capture(browser, 'generative', phone, 'detail')
    await capture(browser, 'language', desktop, 'language')
    const flat = await engine(true)
    await capture(flat, 'foyer', { width: 1280, height: 800 }, 'fallback', [], true)
    await rooms({ browser, flat, desktop, phone, tablet, base, out, open })
  }
  if (errors.length) throw new Error(errors.join('\n'))
} finally {
  for (const browser of browsers) await browser.close()
  await server.close()
}
