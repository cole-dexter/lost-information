import { button, expect, image, packet, test } from './fixtures.ts'

test('bad predictor manifest and tampered weights block inference and can be retried', async ({
  page,
}) => {
  const path = '**/collection/language.json'
  await page.route(path, (route) => route.fulfill({ json: { format: 'MLM0' } }))
  await page.goto('/#language')
  await expect(page.getByRole('alert')).toContainText('integrity check')
  await expect(page.locator('.packet-size')).toHaveCount(0)
  await page.unroute(path)
  const model = '**/collection/predictor.bin'
  await page.route(model, async (route) => {
    const response = await route.fetch()
    const body = await response.body()
    body[200] ^= 1
    await route.fulfill({ response, body })
  })
  await button(page, 'Try again').click()
  await expect(page.getByRole('alert')).toContainText('integrity check')
  await page.unroute(model)
  await button(page, 'Try again').click()
  await packet(page, 45)
})

test('fullscreen and a changed OS motion preference update their controls', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.sculpture')).toHaveAttribute('data-render', 'webgl')
  await button(page, 'Enter fullscreen').click()
  await expect(button(page, 'Exit fullscreen')).toBeVisible()
  expect(await page.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(
    true,
  )
  await button(page, 'Exit fullscreen').click()
  await expect(button(page, 'Enter fullscreen')).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(button(page, 'Pause motion')).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(button(page, 'Enable motion')).toBeVisible()
})

test('offline is opt-in, all experiments reload without a network and removal is scoped', async ({
  page,
  context,
}) => {
  await page.goto('/#language')
  await packet(page, 45)
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(false)
  await page.evaluate(() => caches.open('other-application').then(() => true))
  await button(page, 'Your text').click()
  await page.getByRole('textbox').fill('Never cache this text')
  await button(page, 'Field notes').click()
  const expected = Number(await page.locator('meta[name=museum-bytes]').getAttribute('content'))
  expect(expected).toBeGreaterThan(0)
  await expect(page.locator('.offline-note')).toContainText(`${expected.toLocaleString('en-US')} B`)
  await button(page, 'Save offline').click()
  await expect(button(page, 'Remove offline copy')).toBeEnabled({ timeout: 60_000 })
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true)
  const urls = await page.evaluate(async () => {
    const key = (await caches.keys()).find((k) => k.startsWith('lost-info-v1-'))
    if (!key) return []
    const cache = await caches.open(key)
    return (await cache.keys()).map((r) => r.url)
  })
  expect(urls.some((url) => url.includes('seed-241.png'))).toBe(true)
  expect(urls.some((url) => url.includes('predictor.bin'))).toBe(true)
  expect(urls.some((url) => url.includes('mozjpeg_enc'))).toBe(true)
  expect(urls.some((url) => url.includes('transformer.bin'))).toBe(true)
  expect(urls.some((url) => url.endsWith('.mec'))).toBe(true)
  expect(urls.some((url) => url.includes('tabby-192-241.png'))).toBe(true)
  expect(urls.some((url) => /\.(?:safetensors|pt|pth|ckpt|onnx|map)$/.test(url))).toBe(false)
  expect(
    urls.every((url) => new URL(url).search === '' && url.startsWith('http://127.0.0.1:4321/')),
  ).toBe(true)
  // Simulate eviction and corruption while the service worker remains registered.
  await button(page, 'Close').click()
  const removed = await page.evaluate(async () => {
    const key = (await caches.keys()).find((k) => k.startsWith('lost-info-v1-'))
    if (!key) return false
    const cache = await caches.open(key)
    await cache.put('/mind/transformer.bin', new Response(new Uint8Array(56396)))
    return cache.delete('/collection/seed-241.png')
  })
  expect(removed).toBe(true)
  await button(page, 'Field notes').click()
  await expect(button(page, 'Save offline')).toBeEnabled()
  const repaired: string[] = []
  context.on('request', (request) => {
    if (request.serviceWorker()) repaired.push(new URL(request.url()).pathname)
  })
  await button(page, 'Save offline').click()
  await expect(button(page, 'Remove offline copy')).toBeEnabled()
  expect(repaired.sort()).toEqual(['/collection/seed-241.png', '/mind/transformer.bin'])
  await context.setOffline(true)
  await page.reload()
  await packet(page, 45)
  await page.goto('/index.html#learned')
  await packet(page, 18961)
  for (const [route, bytes] of [
    ['lossless', 1066779],
    ['lossy', 6110],
    ['learned', 18961],
    ['generative', 51199],
  ] as const) {
    await page.goto(`/#${route}`)
    await packet(page, bytes)
  }
  await button(page, '241').click()
  await expect(image(page, 'Seed 241')).toBeVisible()
  // Reload each new entry point as well as its lazy dependencies while disconnected.
  for (const room of ['chamber', 'arena', 'thought', 'limits']) {
    await page.goto(`/#${room}`)
    await page.reload()
    if (room === 'chamber') {
      await button(page, 'Reveal original').click()
      await expect(image(page, 'Original')).toBeVisible()
    } else if (room === 'arena') {
      await expect(image(page, 'JPEG Q29')).toBeVisible()
      await button(page, 'Audio').click()
      await expect(page.locator('.transport')).toBeVisible()
      await button(page, 'Text').click()
      await expect(page.locator('.receipt')).toContainText('verified')
    } else if (room === 'thought') {
      await expect(page.locator('.glyph-info')).toContainText('Byte 26')
      await button(page, 'Try your own').click()
      await page.getByRole('textbox').fill('Offline 🐈')
      await button(page, 'Use this text').click()
      await expect(page.locator('.receipt')).toContainText('12 B verified')
    } else {
      await button(page, 'Secure random').click()
      await expect(page.locator('.specimen-string')).toContainText('Secure draw')
      await expect(page.getByText('All 32 packets matched their inputs')).toBeVisible()
    }
  }
  await context.setOffline(false)
  await button(page, 'Field notes').click()
  await button(page, 'Remove offline copy').click()
  await expect(button(page, 'Save offline')).toBeEnabled()
  expect(await page.evaluate(() => caches.keys())).toEqual(['other-application'])
  expect(
    await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration('/'))),
  ).toBe(false)
})

test('bad collection manifest and altered bytes fail before display, retry recovers', async ({
  page,
}) => {
  const manifest = '**/collection/images.json'
  await page.route(manifest, (route) => route.fulfill({ json: { version: 99 } }))
  await page.goto('/#learned')
  await expect(page.getByRole('alert')).toContainText('integrity check')
  await expect(button(page, 'Measurements')).toHaveCount(0)
  await page.unroute(manifest)
  const stream = '**/collection/q4.mif'
  await page.route(stream, async (route) => {
    const response = await route.fetch()
    const body = await response.body()
    body[50] ^= 1
    await route.fulfill({ response, body })
  })
  await button(page, 'Try again').click()
  await expect(page.getByRole('alert')).toContainText('integrity check')
  await page.unroute(stream)
  await button(page, 'Try again').click()
  await packet(page, 18961)
})

test('unavailable WebAssembly still permits gzip and both curated image experiments', async ({
  page,
}) => {
  const script = '**/assets/worker-*.js'
  await page.route(script, async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: `self.WebAssembly=undefined;\n${await response.text()}`,
    })
  })
  await page.goto('/#lossy')
  await expect(page.getByRole('alert')).toContainText('WebAssembly')
  await page.goto('/#lossless')
  await packet(page, 1066779)
  await page.goto('/#learned')
  await packet(page, 18961)
  await page.goto('/#generative')
  await packet(page, 51199)
  await page.unroute(script)
  await page.goto('/#lossy')
  await packet(page, 6110)
})

test('WebGL context loss switches to a working flat renderer', async ({ page }) => {
  await page.goto('/')
  const sculpture = page.locator('.sculpture')
  await expect(sculpture).toHaveAttribute('data-render', 'webgl')
  const canvas = page.locator('.canvas-wrap canvas')
  await canvas.evaluate((node: HTMLCanvasElement) =>
    node.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(),
  )
  await expect(sculpture).toHaveAttribute('data-render', 'flat')
  await page.getByRole('slider').press('ArrowRight')
  await expect(button(page, 'Reset view')).toBeVisible()
  await button(page, 'Reset view').click()
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuenow', '0')
})
