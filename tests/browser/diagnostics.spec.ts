import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import type { Page, TestInfo } from '@playwright/test'
import { follow, PHRASES } from '../../src/mind/coding.ts'
import { orderFor, SEEDS } from '../../src/mind/limits.ts'
import { expandRecipe } from '../../src/mind/recipe.ts'
import { readTransformer } from '../../src/mind/transformer.ts'
import { button, expect, noOverflow, saveFile, test } from './fixtures.ts'

const weights = readTransformer(readFileSync('public/mind/transformer.bin'))

test('the model guesses from the prefix alone and the transmitted suffix can disagree', async ({
  page,
}, info) => {
  await page.goto('/#thought')
  await button(page, 'Let the model continue').press('Enter')
  const branch = page.locator('.branch')
  await expect(branch.locator('[role=status]')).toContainText('At byte 26')
  await expect(branch.locator('.passage').first()).toContainText('blue.')
  await expect(branch.locator('.passage').last()).toContainText('a·little·the')
  await branch.locator('summary').click()
  await expect(branch.locator('tbody tr')).toHaveCount(12)
  const saved = await exported(page, info, 'Save continuation & packet', 'continued')
  expect(saved.continuation.offset).toBe(25)
  expect(saved.continuation.choices[0]).toEqual({ byte: 97, count: 3857, total: 32735 })
  await button(page, 'Uncoded next prediction').click()
  await expect(branch.locator('[role=status]')).toContainText('The packet ends here')
  await page.setViewportSize({ width: 320, height: 680 })
  await noOverflow(page)
})

test('only the seeded samples can export a known-generator description', async ({ page }, info) => {
  await page.goto('/#limits')
  await button(page, 'Seeded bytes').click()
  await expect(page.locator('.recipe')).toContainText('All 192 bytes regenerated')
  const { file, bytes } = await saveFile(page, 'Save generator packet')
  expect(file).toEqual('seed-41.mxs')
  expect(bytes.toString('hex')).toBe('4d58533100c000000029')
  const reference = (await saveFile(page, 'Save input')).bytes
  expect(Buffer.from(expandRecipe(bytes))).toEqual(reference)
  await writeFile(info.outputPath(file), bytes)
  await writeFile(info.outputPath('seed-41.bin'), reference)
  await page.setViewportSize({ width: 320, height: 680 })
  await page.locator('.recipe summary').click()
  await noOverflow(page)
  await button(page, 'Secure random').click()
  await expect(page.getByText('All 32 packets matched their inputs')).toBeVisible()
  await expect(page.locator('.recipe')).toHaveCount(0)
})

async function exported(page: Page, info: TestInfo, buttonName: string, name: string) {
  const { file, bytes } = await saveFile(page, buttonName)
  expect(file).toMatch(/\.json$/)
  // Optional, local replay of the browser's exact files with tools/verify_export.py.
  await writeFile(info.outputPath(`${name}.json`), bytes)
  return JSON.parse(bytes.toString('utf8'))
}

test('arithmetic intervals, exact model traces, contrasting surprise and writer privacy', async ({
  page,
}, info) => {
  await page.goto('/')
  await page.locator('.index-bar [href="#thought"]').click()
  const step = page.getByRole('slider', { name: 'Encoding step' })
  const bits = page.locator('.emitted-bits')
  const save = (tag: string) => exported(page, info, 'Save full trace & projection', tag)
  await expect(step).toHaveValue('26')
  const blue = await save('blue')
  const original = follow(Buffer.from(PHRASES[0]), weights)
  const { file, bytes: bin } = await saveFile(page, 'Save packet')
  const source = await saveFile(page, 'Save input')
  expect(file).toBe('thought-transformer.mtr')
  expect(source.file).toBe('thought.bin')
  expect(source.bytes).toEqual(Buffer.from(PHRASES[0]))
  await writeFile(info.outputPath(file), bin)
  await writeFile(info.outputPath(source.file), source.bytes)
  expect(bin).toEqual(Buffer.from(original.packet.wire))
  expect(blue.wire).toEqual([...bin])
  expect(blue.intervals).toEqual(original.intervals)
  expect(blue.rows).toHaveLength(31)
  expect(blue.projection.endInclusive).toBe(25)
  expect(blue.input).toEqual(blue.decoded)
  await step.press('Home')
  await expect(page.locator('.passage mark')).toHaveText('T')
  await expect(page.locator('.interval-strip').first()).toContainText('0 – 4,294,967,295')
  const body = [...bin.subarray(8)].map((v) => v.toString(2).padStart(8, '0')).join('')
  await expect(bits.locator('mark')).toHaveText(body.slice(0, original.intervals[0].written))
  await step.press('End')
  await expect(page.locator('.glyph-info')).toContainText('uncoded')
  const start = original.intervals.at(-1)?.written
  await expect(bits.locator('mark')).toHaveText(body.slice(start, original.packet.bits))
  await page.getByRole('combobox', { name: 'Sentence', exact: true }).selectOption('1')
  await expect(page.locator('.passage mark')).toHaveText('q')
  const quartz = await save('quartz')
  expect(blue.rows.slice(0, 26)).toEqual(quartz.rows.slice(0, 26))
  expect(blue.intervals[25]).not.toEqual(quartz.intervals[25])
  expect(blue.projection).toEqual(quartz.projection)
  await page.getByRole('combobox', { name: 'Sentence', exact: true }).selectOption('3')
  await expect(step).toHaveValue('49')
  const reset = await save('reset')
  expect(reset.rows[48]).toEqual(reset.rows[0])
  expect(reset.projection.start).toBe(48)
  // Existing model is resident. No network access even for the custom text.
  await page.context().setOffline(true)
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().startsWith('http')) requests.push(request.url())
  })
  await button(page, 'Try your own').click()
  const secret = `${'A'.repeat(46)}🦋 Ω水\n🙂`
  await page.getByRole('textbox').fill(secret)
  await button(page, 'Use this text').click()
  await expect(page.locator('.passage mark')).toHaveText('🙂')
  await expect(page.locator('.receipt')).toContainText(`${Buffer.byteLength(secret)} B verified`)
  const custom = await save('unicode')
  expect(Buffer.from(custom.decoded).toString('utf8')).toBe(secret)
  expect(custom.rows[48].symbol).toBe(256)
  expect(custom.rows[49].symbol).toBe(Buffer.from(secret)[48])
  expect((await saveFile(page, 'Save input')).bytes).toEqual(Buffer.from(secret))
  expect(requests).toEqual([])
})

test('order control, live secure draws, raw data, maximum noise and stale jobs', async ({
  page,
}, info) => {
  await page.goto('/#limits')
  const verified = page.getByText('All 32 packets matched their inputs')
  const shuffle = button(page, 'Shuffle the same eight samples')
  const original = (name: string) =>
    exported(page, info, 'Save all inputs, packets & measurements', name)
  const shuffled = (name: string) => exported(page, info, 'Save shuffled results', name)
  await expect(verified).toBeVisible()
  const grammar = await original('grammar')
  expect(grammar.summary[3].mean).toBe(65.75)
  expect(grammar.permutation).toBeNull()
  await shuffle.click()
  await expect(page.getByText('32 shuffled packets verified')).toBeVisible()
  const clean = await shuffled('reordered')
  expect(clean.summary[3].mean).toBe(198.875)
  expect(clean.permutation.order).toEqual(orderFor(192))
  for (const [i, seed] of SEEDS.entries()) {
    expect(clean.trials[i].seed).toBe(seed)
    expect(clean.trials[i].H0).toBe(grammar.trials[i].H0)
  }
  await button(page, 'Close shuffle').click()
  await expect(button(page, 'Save shuffled results')).toHaveCount(0)
  await button(page, '384 B').click()
  const chance = page.getByRole('slider', { name: 'Replacement chance' })
  await chance.press('End')
  await chance.press('ArrowLeft')
  await chance.press('End')
  await expect(verified).toBeVisible()
  await expect(page.locator('.strands figcaption')).toContainText('384 positions were replaced')
  const noisy = await original('noisy')
  expect(noisy.plan).toEqual({ length: 384, pattern: 'mixed', noise: 100 })
  await button(page, 'Repeat').click()
  await button(page, 'Seeded bytes').click()
  await button(page, '64 B').click()
  await button(page, 'Secure random').click()
  await expect(verified).toBeVisible()
  const draws = await original('fresh')
  expect(draws.randomness).toBe('crypto.getRandomValues')
  await shuffle.click()
  const twin = await shuffled('fresh-paired')
  for (let i = 0; i < 8; i++) {
    const r = draws.trials[i]
    expect(r.seed).toBeNull()
    const input = Buffer.from(r.input.hex, 'hex')
    expect(input).toHaveLength(64)
    expect(twin.trials[i].input.hex).toBe(
      Buffer.from(orderFor(64).map((k) => input[k])).toString('hex'),
    )
    expect(twin.trials[i].H0).toBe(r.H0)
  }
  await page.setViewportSize({ width: 320, height: 700 })
  await noOverflow(page)
})

test('changing the context affects the model only before its reset', async ({ page }, info) => {
  await page.goto('/#thought')
  const open = button(page, 'Change an earlier byte')
  const save = (name: string) => exported(page, info, 'Save both inputs & edited trace', name)
  await open.click()
  const feedback = page.locator('.intervention [role=status]')
  await expect(feedback).toContainText('3.95%')
  await expect(feedback).toContainText('0.0061%')
  const edited = await save('altered')
  expect(edited.intervention.index).toBe(25)
  expect(edited.intervention.distance).toBeGreaterThan(0)
  expect(edited.intervention.at).toBe(24)
  expect(Buffer.from(edited.intervention.originalInput).toString()).toBe(PHRASES[0])
  expect(edited.wire.length).toBe(20)
  expect(edited.input[24]).toBe(113)
  await page.getByRole('combobox', { name: 'Earlier byte' }).selectOption('2')
  await page.getByRole('combobox', { name: 'Replace with' }).selectOption('84')
  await expect(page.locator('.intervention mark')).toHaveText('T')
  await expect(page.getByText('Both messages decoded')).toBeVisible()
  await button(page, 'Close comparison').click()
  await page.getByRole('combobox', { name: 'Sentence', exact: true }).selectOption('3')
  await expect(page.locator('.glyph-info')).toContainText('Byte 49')
  await open.click()
  await expect(feedback).toContainText('before the last context reset')
  const reset = await save('pre-reset')
  expect(reset.intervention.at).toBe(47)
  expect(reset.intervention.distance).toBe(0)
  expect(reset.intervention.attentionBefore).toBeNull()
  await page.setViewportSize({ width: 320, height: 568 })
  await noOverflow(page)
  await page.getByRole('slider', { name: 'Encoding step' }).press('Home')
  await expect(page.locator('.change-byte')).toContainText('Choose a coded target')
})

test('five levels use the same seeds and return to the selected live experiment', async ({
  page,
}, info) => {
  await page.goto('/#limits')
  await button(page, 'Run five noise levels').click()
  await expect(page.getByText('160 packets verified')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.noise-experiment tbody tr')).toHaveCount(5)
  const file = await exported(page, info, 'Save all five trials', 'sweep')
  expect(file.sweep).toHaveLength(5)
  for (const [i, stage] of file.sweep.entries()) {
    expect(stage.plan).toEqual({ pattern: 'mixed', length: 192, noise: i * 25 })
    for (const [n, seed] of SEEDS.entries()) {
      expect(stage.trials[n].seed).toBe(seed)
      if (i)
        expect(stage.trials[n].replaced).toBeGreaterThanOrEqual(
          file.sweep[i - 1].trials[n].replaced,
        )
    }
  }
  expect(file.sweep[0].summary[3].mean).toBe(65.75)
  await page.getByRole('combobox', { name: 'Compare noise for', exact: true }).selectOption('gzip')
  await expect(page.locator('.noise-experiment [role=status]')).toContainText('Gzip')
  await page.setViewportSize({ width: 320, height: 568 })
  await noOverflow(page)
  await button(page, 'Inspect 75% noise').press('Enter')
  const slider = page.getByRole('slider', { name: 'Replacement chance' })
  await expect(slider).toBeFocused()
  await expect(slider).toHaveValue('75')
  await expect(page.locator('.receipt h3')).toHaveText('Gzip')
  const result = await exported(page, info, 'Save all inputs, packets & measurements', 'chosen')
  expect(result).toEqual(file.sweep[3])
  await button(page, 'Run five noise levels').click()
  await button(page, 'Close noise study').click()
  await expect(page.locator('.noise-experiment')).toHaveCount(0)
})
