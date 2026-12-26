import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { button, expect, image, packet, test } from './fixtures.ts'

test('the illuminated core visibly follows real packet sizes and lossless expansion restores the view', async ({
  page,
}) => {
  async function span() {
    await expect(page.locator('.sculpture')).toHaveAttribute('data-render', 'webgl')
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))),
        ),
    )
    const crop = PNG.sync.read(await page.locator('.object-view .sculpture').screenshot())
    const columns = new Uint32Array(crop.width)
    for (let y = Math.floor(crop.height * 0.1); y < crop.height * 0.85; y++) {
      for (let x = 0; x < crop.width; x++) {
        const i = (y * crop.width + x) * 4
        const blue = crop.data[i + 2]
        if (blue > 105 && blue - crop.data[i] > 30) columns[x]++
      }
    }
    // Require six lit pixels per column to exclude sparse dust around the artwork.
    const first = columns.findIndex((n) => n >= 6)
    const last = columns.findLastIndex((n) => n >= 6)
    expect(first).toBeGreaterThanOrEqual(0)
    return last - first + 1
  }
  await page.goto('/#lossless')
  await packet(page, 1066779)
  const source = await span()
  await button(page, 'Packed').click()
  const gzip = await span()
  expect(gzip).toBeLessThan(source * 0.7)
  await button(page, 'Decoded').click()
  expect(Math.abs((await span()) - source)).toBeLessThan(3)
  await page.goto('/#lossy')
  await packet(page, 6110)
  await button(page, 'Sculpture').click()
  await button(page, 'Packed').click()
  const low = await span()
  const quality = page.getByRole('slider', { name: 'JPEG quality' })
  await quality.press('End')
  await packet(page, 442911)
  const high = await span()
  expect(high).toBeGreaterThan(low * 1.5)
  expect(high).toBeLessThan(gzip)
  await quality.press('Home')
  await packet(page, 2022)
  expect(await span()).toBeLessThan(low)
})

test('RGB probe reads exact image samples on both sides independent of gain and zoom', async ({
  page,
}) => {
  function expected(file: string, x: number, y: number) {
    const frame = PNG.sync.read(readFileSync(`public/collection/${file}.png`))
    const start = 4 * (y * frame.width + x)
    return frame.data.subarray(start, start + 3).join(' ')
  }
  async function samples(x: number, y: number, left = 'reference', right = 'seed-17') {
    await expect(page.locator('.coordinate')).toHaveText(`X ${x} · Y ${y}`)
    await expect(page.locator('.pixel-data b')).toHaveText([
      expected(left, x, y),
      expected(right, x, y),
    ])
  }
  await page.goto('/#generative')
  await packet(page, 51199)
  await button(page, 'Read RGB').click()
  await samples(626, 268)
  await expect(page.locator('.pixel-marker')).toHaveCount(2)
  const control = button(page, 'Hide RGB')
  await control.press('ArrowRight')
  await control.press('ArrowUp')
  await samples(627, 267)
  await button(page, '8× · Magnify 8 times').click()
  await button(page, 'Difference').click()
  await page.getByRole('combobox', { name: 'Difference gain' }).selectOption('16')
  await expect(image(page, 'Absolute RGB difference times 16')).toBeVisible()
  await samples(627, 267)
  await page.getByRole('combobox', { name: 'Compare with' }).selectOption('1')
  await expect(page.locator('.peer')).toHaveText(/Seed 83 vs Seed 17/)
  await samples(627, 267, 'seed-83')
  await button(page, 'Move detail area with pointer or arrow keys').press('Enter')
  await samples(384, 288, 'seed-83')
  await control.click()
  await expect(page.locator('.pixel-marker')).toHaveCount(0)
})
