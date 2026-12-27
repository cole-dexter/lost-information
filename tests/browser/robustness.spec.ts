import type { Page } from '@playwright/test'
import { button, expect, image, packet, test } from './fixtures.ts'

test('a failed room module offers an explicit reload at the same exhibit', async ({ page }) => {
  // Simulate a broken module without generating an unhandled resource error.
  await page.route(
    '**/assets/Anatomy-*.js',
    (route) =>
      route.fulfill({ contentType: 'text/javascript', body: 'throw new Error("test failure")' }),
    { times: 1 },
  )
  await page.goto('/')
  await page.locator('.index-bar [href="#thought"]').click()
  await expect(page.getByRole('alert')).toContainText('Reloading clears local photos')
  await button(page, 'Reload this room').press('Enter')
  await expect(page.locator('.glyph-info')).toContainText('Byte 26 of 30')
  await expect(page).toHaveURL(/#thought$/)
})

async function tamper(page: Page, pattern: string) {
  await page.route(
    pattern,
    async (route) => {
      const response = await route.fetch()
      const bytes = await response.body()
      bytes[Math.floor(bytes.length / 2)] ^= 1
      await route.fulfill({ response, body: bytes })
    },
    { times: 1 },
  )
}

test('the original JPEG worker checks both WebAssembly modules before use', async ({ page }) => {
  for (const part of ['enc', 'dec']) {
    await tamper(page, `**/assets/mozjpeg_${part}-*.wasm`)
    await page.goto('/#lossy')
    await expect(page.getByRole('alert')).toContainText('integrity check')
    await expect(page.locator('.packet-size strong')).toHaveCount(0)
    await button(page, 'Try again').click()
    await packet(page, 6110)
    await page.goto('/#lossless')
    await packet(page, 1066779)
  }
})

test('altered activations model, chamber condition, replay and speech packets fail closed and retry', async ({
  page,
}) => {
  const retry = button(page, 'Try again')
  const alert = page.getByRole('alert')
  await tamper(page, '**/mind/transformer.bin')
  await page.goto('/#thought')
  await expect(alert).toContainText('Local inference failed')
  await expect(page.locator('.receipt')).toHaveCount(0)
  await retry.click()
  await expect(page.locator('.receipt')).toBeVisible()
  await tamper(page, '**/chamber/chamber.json')
  await page.goto('/#chamber')
  await expect(alert).toContainText('integrity')
  await expect(button(page, 'Save record')).toHaveCount(0)
  await tamper(page, '**/chamber/tabby-192.png')
  await retry.click()
  await expect(alert).toContainText('integrity')
  await expect(image(page, 'Seed 83')).toHaveCount(0)
  await retry.click()
  await expect(image(page, 'Seed 83')).toBeVisible()
  await tamper(page, '**/arena/q29.jpg')
  await page.goto('/#arena')
  await expect(alert).toContainText('integrity')
  await expect(image(page, 'JPEG Q29')).toHaveCount(0)
  await retry.click()
  await expect(image(page, 'JPEG Q29')).toBeVisible()
  await tamper(page, '**/sound/encodec-6.mec')
  await button(page, 'Audio').click()
  await expect(alert).toContainText('integrity')
  await expect(button(page, 'Play recording')).toHaveCount(0)
  await tamper(page, '**/sound/opus-6.wav')
  await retry.click()
  await expect(alert).toContainText('integrity')
  await expect(button(page, 'Play recording')).toHaveCount(0)
  await retry.click()
  await expect(button(page, 'Play recording')).toBeVisible()
})

test('absent WebAssembly and Web Audio preserve reference, transcript, charts and downloadable packets', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { value: undefined })
    Object.defineProperty(window, 'WebAssembly', { value: undefined })
  })
  await page.goto('/#arena')
  await expect(page.getByText(/JPEG inspection requires WebAssembly/)).toBeVisible()
  await expect(image(page, 'Original')).toBeVisible()
  await expect(image(page, 'Learned L4')).toBeVisible()
  await expect(button(page, 'Save JPEG')).toBeEnabled()
  await button(page, 'Audio').click()
  await button(page, 'Play recording').click()
  await expect(page.getByRole('alert')).toContainText('Playback needs Web Audio')
  await expect(page.locator('.transcript')).toContainText('The picture is gone')
  await expect(page.getByRole('img', { name: /EnCodec spectrogram/ })).toBeVisible()
  await expect(button(page, 'Save MEC1')).toBeEnabled()
  await button(page, 'Text').click()
  await expect(page.locator('.receipt')).toContainText('verified')
})

test('a browser without workers still exposes independent exhibits and navigation', async ({
  page,
}) => {
  await page.addInitScript(() => Object.defineProperty(window, 'Worker', { value: undefined }))
  await page.goto('/#limits')
  await expect(page.getByRole('alert')).toContainText('Local inference failed')
  await expect(page.locator('.specimen-string')).toHaveCount(0)
  await button(page, 'Try again').click()
  await expect(page.getByRole('alert')).toContainText('worker support')
  await page.locator('.index-bar [href="#chamber"]').click()
  await expect(image(page, 'Seed 17')).toBeVisible()
})

test('a failed secure draw discards the partial set and offers reproducible experiments', async ({
  page,
}) => {
  await page.route('**/assets/worker-*.js', async (route) => {
    const response = await route.fetch()
    const unavailable = `{
      const draw = crypto.getRandomValues.bind(crypto)
      let total = 0
      crypto.getRandomValues = (values) => {
        if (++total > 2) throw new Error('Unavailable')
        return draw(values)
      }
    }`
    await route.fulfill({ response, body: `${unavailable}\n${await response.text()}` })
  })
  await page.goto('/#limits')
  await expect(page.locator('.distribution-plot')).toBeVisible()
  await button(page, 'Secure random').click()
  await expect(page.getByRole('alert')).toContainText('Secure randomness is unavailable')
  await expect(page.locator('.distribution-plot')).toHaveCount(0)
  await expect(page.locator('.specimen-string')).toHaveCount(0)
  await button(page, 'Seeded bytes').click()
  await expect(page.locator('.specimen-string')).toContainText('Seed 41')
  await expect(page.getByText('All 32 packets matched their inputs')).toBeVisible()
})
