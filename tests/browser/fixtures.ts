import { readFile } from 'node:fs/promises'
import { test as base, expect, type Locator, type Page } from '@playwright/test'

export { expect }

export const test = base.extend<{ watch: undefined }>({
  watch: [
    async ({ page, baseURL }, use) => {
      const problems: string[] = []
      page.on('pageerror', (e) => problems.push(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') problems.push(m.text().slice(0, 320))
      })
      page.on('request', (req) => {
        const url = new URL(req.url())
        // Blob URLs are used for explicit file downloads.
        if (
          (url.protocol === 'http:' || url.protocol === 'https:') &&
          (url.origin !== baseURL || req.method() !== 'GET')
        )
          problems.push(`${req.method()} ${req.url()}`)
      })
      page.on('response', (res) => {
        if (res.status() >= 400) problems.push(`${res.status()} ${res.url()}`)
      })
      await use(undefined)
      expect(problems, 'Uncaught errors, blocked resources or unexpected network requests').toEqual(
        [],
      )
    },
    { auto: true },
  ],
})

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })
export const image = (page: Page, label: string) =>
  page.getByRole('img', { name: label, exact: true })

export async function packet(page: Page, bytes: number) {
  await expect(page.locator('.packet-size strong')).toHaveText(`${bytes.toLocaleString('en-US')} B`)
  await expect(button(page, 'Measurements')).toBeEnabled()
}
export async function noOverflow(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(1)
  // Decorative light and the wing particles deliberately bleed past their grid
  // tracks. Test each visible control and text block against the actual screen.
  const overflow = await page
    .locator(
      'button:not(.skip), a, input:not([hidden]), textarea, select, [role=slider], h1, h2, p',
    )
    .evaluateAll((nodes) =>
      nodes
        .map((n) => ({ n, rect: n.getBoundingClientRect() }))
        .filter(({ rect }) => rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1))
        .map(({ n, rect }) => [n.tagName, n.className, rect.left, rect.right]),
    )
  expect(overflow).toEqual([])
}
export async function saveFile(page: Page, control: string, asLink = false) {
  // Some tours request 30 real files on one page. Use a human-length press so
  // a fast runner stays below Chromium's burst limit of ten downloads per second.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    (asLink ? link(page, control) : button(page, control)).click({ delay: 125 }),
  ])
  return { file: download.suggestedFilename(), bytes: await readFile(await download.path()) }
}
export async function drag(page: Page, target: Locator, from: number, to: number) {
  await target.scrollIntoViewIfNeeded()
  const box = await target.boundingBox()
  if (!box) throw new Error('Missing drag target')
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width * from, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * to, y, { steps: 7 })
  await page.mouse.up()
}
