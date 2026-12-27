import type { Locator, Page } from '@playwright/test'
import { PNG } from 'pngjs'
import gallery from '../../public/arena/images.json' with { type: 'json' }
import collection from '../../public/collection/images.json' with { type: 'json' }
import { arenaScene, compare, imageMatch } from '../../src/arena/frontier.ts'
import { parseImages } from '../../src/arena/records.ts'
import { parseCollection } from '../../src/collection.ts'
import { project } from '../../src/wings/volume.ts'
import { button, drag, expect, image, link, noOverflow, packet, test } from './fixtures.ts'

async function gesturesFor(page: Page) {
  const gestures = await page.context().newCDPSession(page)
  async function swipe(target: Locator, from: number, to: number, vertical = false) {
    await target.scrollIntoViewIfNeeded()
    const box = await target.boundingBox()
    if (!box) throw new Error('Missing gesture target')
    for (let step = 0; step <= 8; step++) {
      const fraction = from + ((to - from) * step) / 8
      const x = box.x + box.width * (vertical ? 0.5 : fraction)
      const y = box.y + box.height * (vertical ? fraction : 0.5)
      await gestures.send('Input.dispatchTouchEvent', {
        type: step ? 'touchMove' : 'touchStart',
        touchPoints: [{ x, y, id: 1 }],
      })
    }
    await gestures.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  return swipe
}

test('a single touch drags the turntable, divider, detail locator and quality slider', async ({
  page,
}) => {
  const swipe = await gesturesFor(page)
  await page.goto('/')
  const turn = page.getByRole('slider', { name: 'Rotate sculpture' })
  await swipe(turn, 0.25, 0.75)
  await expect(turn).not.toHaveAttribute('aria-valuenow', '0')
  await expect(page.locator('.canvas-wrap canvas')).toHaveCSS('transform', /matrix/)
  await button(page, 'Reset view').tap()
  await expect(turn).toHaveAttribute('aria-valuenow', '0')
  await expect(page.locator('.canvas-wrap canvas')).toHaveCSS('transform', 'none')
  await page.goto('/#lossy')
  await packet(page, 6110)
  const divider = page.getByRole('slider', { name: 'Comparison divider' })
  await swipe(divider, 0.5, 0.14)
  await expect.poll(() => divider.inputValue().then(Number)).toBeLessThan(25)
  await button(page, '4× · Magnify 4 times').tap()
  const overview = button(page, 'Move detail area with pointer or arrow keys')
  await swipe(overview, 0.8, 0.3)
  await expect
    .poll(() => overview.locator('span').evaluate((el) => Number.parseFloat(el.style.left)))
    .toBeLessThan(40)
  const quality = page.getByRole('slider', { name: 'JPEG quality' })
  await swipe(quality, 0.08, 0.9)
  await expect.poll(() => quality.inputValue().then(Number)).toBeGreaterThan(75)
  await expect(button(page, 'Measurements')).toBeEnabled()
  await noOverflow(page)

  // A horizontal swipe must not swallow the next tap. A vertical gesture on
  // the same surface must still scroll the page without moving the sculpture.
  await page.setViewportSize({ width: 390, height: 568 })
  await page.goto('/#lossless')
  await packet(page, 1066779)
  await swipe(turn, 0.75, 0.25)
  await expect(turn).not.toHaveAttribute('aria-valuenow', '0')
  await button(page, 'Reset view').tap()
  await expect(turn).toHaveAttribute('aria-valuenow', '0')
  await turn.scrollIntoViewIfNeeded()
  const start = await page.evaluate(() => scrollY)
  await swipe(turn, 0.8, 0.2, true)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(start + 20)
  await expect(turn).toHaveAttribute('aria-valuenow', '0')
  await expect(button(page, 'Reset view')).toHaveCount(0)
})

test('the 2D fallback is interactive and the 3D bundle is never fetched', async ({ page }) => {
  const requested: string[] = []
  page.on('request', (request) => requested.push(request.url()))
  await page.goto('/')
  await expect(page.locator('.sculpture')).toHaveAttribute('data-render', 'flat')
  expect(
    await page.locator('.canvas-wrap canvas').evaluate((node: HTMLCanvasElement) => {
      const data = node.getContext('2d')?.getImageData(0, 0, node.width, node.height).data
      return data?.some((value, i) => i % 4 === 3 && value > 0)
    }),
  ).toBe(true)
  const sculpture = page.getByRole('slider', { name: 'Rotate sculpture' })
  await drag(page, sculpture, 0.42, 0.67)
  await expect(sculpture).not.toHaveAttribute('aria-valuenow', '0')
  await sculpture.press('Home')
  await link(page, 'Begin the tour').tap()
  await packet(page, 1066779)
  await button(page, 'Packed').tap()
  await expect(page.locator('.sculpture.packed')).toHaveAttribute('data-render', 'flat')
  await button(page, 'Compare').tap()
  await expect(image(page, 'Decoded')).toBeVisible()
  await noOverflow(page)
  await link(page, 'Next · Lossy').tap()
  await packet(page, 6110)
  await button(page, 'Difference').tap()
  await expect(image(page, 'Absolute RGB difference times 6')).toBeVisible()
  expect(requested.some((url) => /\/(webgl-|three-core-|three-renderer-)/.test(url))).toBe(false)
})
test('small phones and landscape controls stay within the viewport', async ({ page }) => {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 568, height: 320 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport)
    for (const [route, size] of [
      ['lossless', 1066779],
      ['lossy', 6110],
      ['learned', 18961],
      ['generative', 51199],
      ['language', 45],
    ] as const) {
      await test.step(`${route} at ${viewport.width}`, async () => {
        await page.goto(`/#${route}`)
        await packet(page, size)
        await noOverflow(page)
        if (route === 'language') {
          await button(page, 'Your text').tap()
          await page.getByRole('textbox').fill('🦋'.repeat(130))
          await noOverflow(page)
        }
      })
    }
  }
})

test('thin imports preserve RGB, touch targets and equal spacing in both image panes', async ({
  page,
}) => {
  await page.goto('/#lossy')
  await packet(page, 6110)
  await button(page, '4× · Magnify 4 times').tap()
  await button(page, 'Read RGB').tap()
  const overview = button(page, 'Move detail area with pointer or arrow keys')
  const divider = page.getByRole('slider', { name: 'Comparison divider' })
  for (const [width, height] of [
    [1, 512],
    [512, 1],
    [96, 768],
    [768, 64],
  ]) {
    const png = new PNG({ width, height })
    for (let i = 0; i < width * height; i++) {
      png.data.set([(i % width) % 256, Math.floor(i / width) % 256, 190, 255], 4 * i)
    }
    await page.locator('input[type=file]').setInputFiles({
      name: 'strip.png',
      mimeType: 'image/png',
      buffer: PNG.sync.write(png),
    })
    await expect(page.locator('.privacy')).toContainText(`${width} × ${height}`)
    await expect(button(page, 'Measurements')).toBeEnabled()
    const x = Math.floor(width * 0.832)
    const y = Math.floor(height * 0.433)
    await expect(page.locator('.coordinate')).toHaveText(`X ${x} · Y ${y}`)
    await expect(page.locator('.pixel-data b').first()).toHaveText(`${x % 256} ${y % 256} 190`)
    const host = await page.locator('.photo-space').boundingBox()
    if (!host) throw new Error('Missing photo space')
    for (const target of [overview, divider]) {
      const box = await target.boundingBox()
      if (!box) throw new Error('Missing touch control')
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      expect(box.y).toBeGreaterThanOrEqual(host.y - 1)
      expect(box.y + box.height).toBeLessThanOrEqual(host.y + host.height + 1)
    }
    await button(page, 'Side by side').tap()
    const [a, b] = await page
      .locator('.crop canvas')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width))
    expect(Math.abs(a - b)).toBeLessThan(0.1)
    await button(page, 'Use divider').tap()
    await button(page, 'Restore butterfly').tap()
    await packet(page, 6110)
  }
})

test('touch can pick projected points, rotate diagrams and still scroll vertically', async ({
  page,
}) => {
  const swipe = await gesturesFor(page)
  await page.setViewportSize({ width: 390, height: 660 })
  await page.goto('/#arena')
  await expect(image(page, 'JPEG Q29')).toBeVisible()
  const orbit = page.locator('.orbit-input')
  const scene = arenaScene(
    compare(imageMatch(parseImages(gallery, parseCollection(collection)), false), null),
    3,
  )
  const dot = scene.dots.find((d) => d.key === 0)
  if (!dot) throw new Error('No JPEG Q9 point')
  const aim = project({ yaw: scene.yaw ?? 0, pitch: scene.pitch ?? 0 })(dot.at)
  await orbit.scrollIntoViewIfNeeded()
  const box = await orbit.boundingBox()
  if (!box) throw new Error('No arena')
  const k = (scene.scale ?? 1) * Math.min(box.width * 0.385, box.height * 0.557)
  await orbit.tap({ position: { x: box.width / 2 + aim.x * k, y: box.height / 2 + aim.y * k } })
  await expect(image(page, 'JPEG Q9')).toBeVisible()
  for (const room of ['thought', 'limits', 'arena']) {
    await page.goto(`/#${room}`)
    await swipe(orbit, 0.3, 0.65)
    await expect(orbit).not.toHaveAttribute('aria-valuenow', '0')
    await button(page, 'Reset view').tap()
    await expect(orbit).toHaveAttribute('aria-valuenow', '0')
    await orbit.scrollIntoViewIfNeeded()
    const start = await page.evaluate(() => scrollY)
    await swipe(orbit, 0.83, 0.21, true)
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(start + 15)
    await expect(orbit).toHaveAttribute('aria-valuenow', '0')
    await noOverflow(page)
  }
  await page.goto('/#chamber')
  await expect(image(page, 'Seed 83')).toBeVisible()
  await swipe(page.getByRole('slider', { name: 'Retained width' }), 0.95, 0.04)
  await expect(page.getByRole('slider', { name: 'Retained width' })).toHaveValue('0')
  await button(page, 'Sculpture').tap()
  await expect(page.locator('.sculpture')).toHaveAttribute('data-render', 'flat')
  const turn = page.getByRole('slider', { name: 'Rotate sculpture' })
  await swipe(turn, 0.31, 0.68)
  await expect(turn).not.toHaveAttribute('aria-valuenow', '0')
  await button(page, 'Eye light').tap()
  await expect(image(page, 'Seed 83')).toBeVisible()
  await noOverflow(page)
})

test('each extended room fits a narrow phone, landscape display and portrait tablet', async ({
  page,
}) => {
  for (const [room, ready] of [
    ['thought', '.receipt'],
    ['limits', '.distribution-plot'],
    ['arena', '.arena-inspect'],
    ['chamber', '.crop-question figure'],
  ] as const) {
    await page.goto(`/#${room}`)
    await expect(page.locator(ready).first()).toBeVisible()
    for (const [width, height] of [
      [320, 568],
      [568, 320],
      [844, 390],
      [820, 1180],
      [1024, 768],
    ]) {
      await page.setViewportSize({ width, height })
      await noOverflow(page)
    }
  }
})
