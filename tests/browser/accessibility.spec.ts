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

test('WCAG rule scans of reconstruction, arena and both prediction rooms', async ({ page }) => {
  test.slow()
  await page.goto('/#chamber')
  await expect(button(page, 'Save condition')).toBeVisible()
  await inspect(page, 'Blind comparison')
  await button(page, 'Reveal original').click()
  await button(page, 'Difference').click()
  await button(page, 'Nose').click()
  await expect(page.locator('.pixel-data b').first()).toHaveText('139 58 45')
  await page.locator('summary').filter({ hasText: 'one seed across' }).click()
  await expect(button(page, 'Save width comparison')).toBeVisible()
  await inspect(page, 'Revealed difference and pixel evidence')
  await page.goto('/#arena')
  await expect(button(page, 'Save JPEG')).toBeVisible()
  await page.locator('summary').filter({ hasText: 'Can two computers disagree?' }).click()
  await button(page, 'Find this pixel').click()
  await inspect(page, 'Pareto frontier')
  await button(page, 'Audio').click()
  await expect(page.locator('.transport')).toBeVisible()
  await button(page, 'Include weights').click()
  await button(page, '2D').click()
  await page.locator('summary').filter({ hasText: 'smaller packets' }).click()
  await inspect(page, 'Audio, amortization and 2D')
  await button(page, 'Text').click()
  await expect(page.locator('.receipt')).toBeVisible()
  await inspect(page, 'Exact text competition')
  await page.goto('/#thought')
  await expect(page.locator('.glyph-info')).toBeVisible()
  for (const text of ['All 256', 'All 32', 'Projection coordinates']) {
    await page.locator('summary').filter({ hasText: text }).click()
  }
  const probabilities = page.locator('.table-frame.distribution')
  await expect(probabilities).toHaveAttribute('tabindex', '0')
  await probabilities.press('ArrowDown')
  await expect.poll(() => probabilities.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await button(page, 'Change an earlier byte').click()
  await expect(page.getByText('Both messages decoded')).toBeVisible()
  await button(page, 'Let the model continue').click()
  await page.locator('.branch summary').click()
  await inspect(page, 'Transformer, intervention and all numeric tables')
  await page.setViewportSize({ width: 320, height: 650 })
  await noOverflow(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await button(page, 'Try your own').click()
  await expect(page.getByRole('textbox')).toBeVisible()
  await inspect(page, 'Local sentence')
  await page.goto('/#limits')
  await button(page, 'Shuffle the same eight samples').click()
  await expect(page.getByText('32 shuffled packets verified')).toBeVisible()
  await page.locator('summary').filter({ hasText: 'Every measured' }).click()
  await button(page, 'Run five noise levels').click()
  await expect(button(page, 'Save all five trials')).toBeVisible({ timeout: 45_000 })
  await inspect(page, 'Dispersion, raw packets, noise, shuffle and summary')
  await page.setViewportSize({ width: 320, height: 650 })
  await inspect(page, 'Narrow controls and tables')
  await button(page, 'Seeded bytes').click()
  await page.locator('.recipe summary').click()
  await inspect(page, 'A known rule and its ten-byte description')
})
