// An optional integration test of the complete static build. Each browser gets its
// own origin. Shut down the HTTP server before opening a second museum tab.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, firefox, webkit } from '@playwright/test'
import { preview } from 'vite'

const builds = { chromium, firefox, webkit }
const worker = await readFile(new URL('../dist/worker.js', import.meta.url), 'utf8')
const index = JSON.parse(worker.split('\n')[0].slice('const build = '.length))
const probes = [
  ['lossless', '.packet-size strong', '1,066,779 B'],
  ['lossy', '.packet-size strong', '6,110 B'],
  ['learned', '.packet-size strong', '18,961 B'],
  ['generative', '.packet-size strong', '51,199 B'],
  ['language', '.packet-size strong', '45 B'],
  ['chamber', '.crop-study button', 'Pick 17'],
  ['arena', '.arena-inspect .photograph'],
  ['thought', '.glyph-info', 'Byte 26'],
  ['limits', '.distribution-plot'],
]

async function check(name) {
  const browser = await builds[name].launch({
    executablePath: name === 'webkit' ? webkit.executablePath() : undefined,
    args: name === 'chromium' ? ['--disable-webgl'] : [],
  })
  const host = '127.0.0.1'
  let server
  try {
    server = await preview({ preview: { host, port: 4323, strictPort: true } })
    const origin = `http://${host}:4323`
    const mobile = name !== 'firefox'
    const context = await browser.newContext({
      reducedMotion: 'reduce',
      locale: 'en-US',
      viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 768 },
      hasTouch: mobile,
      isMobile: mobile,
    })
    context.setDefaultTimeout(45000)
    const faults = []
    context.on('page', (page) => {
      page.on('pageerror', (err) => faults.push(err.message))
      page.on('console', (msg) => {
        if (msg.type() === 'error') faults.push(msg.text())
      })
    })
    context.on('request', (request) => {
      if (request.method() !== 'GET' || new URL(request.url()).origin !== origin)
        faults.push(`Unexpected request ${request.url()}`)
    })
    const first = await context.newPage()
    await first.goto(origin)
    const button = (page, label) => page.getByRole('button', { name: label, exact: true })
    await button(first, 'Field notes').click()
    await button(first, 'Save offline').click()
    await button(first, 'Remove offline copy').waitFor({ timeout: 95000 })
    const paths = await first.evaluate(async (name) => {
      const cache = await caches.open(name)
      return (await cache.keys()).map((req) => new URL(req.url).pathname).sort()
    }, `lost-info-v1-${index.version}`)
    assert.deepEqual(paths, index.urls)
    await first.close()
    await server.close()
    server = undefined
    console.log(`${name} ${browser.version()} · ${paths.length} verified paths · server closed`)
    const offline = await context.newPage()
    await offline.goto(origin)
    await offline.locator('.hero-sculpture').waitFor()
    await offline.getByRole('link', { name: 'Begin the tour' }).click()
    for (const [route, selector, text] of probes) {
      await offline.waitForURL(`${origin}/#${route}`)
      const target = offline.locator(selector).first()
      // Exercise both a guided visit and a cold page reload. A hash change
      // alone happens before the room's assets have finished loading.
      await offline.locator('main h1:focus').waitFor()
      await target.waitFor()
      if (text) assert.ok((await target.innerText()).includes(text), route)
      await offline.reload()
      await target.waitFor()
      if (text) assert.ok((await target.innerText()).includes(text), route)
      if (route === 'arena') {
        await button(offline, 'Audio').click()
        await offline.locator('.transport').waitFor()
      }
      if (route === 'chamber') {
        await button(offline, 'Reveal original').click()
        await offline.getByRole('img', { name: 'Original', exact: true }).waitFor()
      }
      await offline.locator('.tour-nav a.primary').click()
    }
    await offline.locator('.hero-sculpture').waitFor()
    await button(offline, 'Field notes').click()
    await button(offline, 'Remove offline copy').click()
    await button(offline, 'Save offline').waitFor()
    assert.deepEqual(await offline.evaluate(() => caches.keys()), [])
    assert.deepEqual(faults, [])
    console.log(`${name} · all nine rooms reloaded offline and the saved copy was removed`)
  } finally {
    await browser.close()
    await server?.close()
  }
}

const selected = process.argv.slice(2)
for (const name of selected.length ? selected : Object.keys(builds)) {
  assert.ok(Object.hasOwn(builds, name), `Unknown browser: ${name}`)
  await check(name)
}
