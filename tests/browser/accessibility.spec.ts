import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { button, expect, noOverflow, packet, test } from './fixtures.ts'

async function inspect(page: Page, label: string) {
  await noOverflow(page)
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  const violations = result.violations.map((v) => ({
    id: v.id,
    count: v.nodes.length,
    node: v.nodes[0].target,
    reason: v.nodes[0].failureSummary,
  }))
  expect.soft(violations, label).toEqual([])
}

test('WCAG rule scans across the galleries and dialogs', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.sculpture')).toHaveAttribute('data-render', 'webgl')
  await inspect(page, 'Entrance')
  await button(page, 'Exhibits').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await inspect(page, 'Exhibits directory')
  await button(page, 'Close').click()
  for (const [route, size] of [
    ['lossless', 1066779],
    ['lossy', 6110],
    ['learned', 18961],
    ['generative', 51199],
    ['language', 45],
  ] as const) {
    await page.goto(`/#${route}`)
    await packet(page, size)
    await inspect(page, route)
    if (route === 'generative') {
      await button(page, 'Read RGB').click()
      await inspect(page, 'RGB values')
      await button(page, 'Measurements').click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await inspect(page, 'Conditional generation record')
      await button(page, 'Close').click()
    }
    if (route === 'lossy') {
      await button(page, 'Difference').click()
      await inspect(page, 'Difference')
      await button(page, 'Measurements').click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await inspect(page, 'Measurements')
      await button(page, 'Close').click()
    }
  }
  await button(page, 'Field notes').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await inspect(page, 'Field notes')
})
