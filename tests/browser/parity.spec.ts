import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import studies from '../../docs/trials.json' with { type: 'json' }
import fixtures from '../fixtures/mind.json' with { type: 'json' }
import { type MeasuredRow, traceHash } from '../trace.ts'
import { button, expect, saveFile, test } from './fixtures.ts'

type SavedRow = Omit<MeasuredRow, 'attention'> & { attention: number[][][] }

test('the same four held-out traces and 64 fixed packets survive each browser engine', async ({
  page,
  browserName,
}, info) => {
  test.slow(browserName === 'webkit', 'High-DPI software rendering and six complete downloads')
  async function record(action: string, name: string) {
    const { file, bytes } = await saveFile(page, action)
    expect(file).toMatch(/\.json$/)
    await writeFile(info.outputPath(`${name}.json`), bytes)
    return JSON.parse(bytes.toString('utf8'))
  }
  await page.goto('/')
  await button(page, 'Exhibits').click()
  await button(page, 'Jump to rooms 06–09').click()
  await page.getByRole('dialog').locator('[href="#thought"]').click()
  const menu = page.getByRole('combobox', { name: 'Sentence', exact: true })
  for (const [i, reference] of fixtures.slice(0, 4).entries()) {
    if (i) await menu.selectOption(String(i))
    await expect(page.locator('.receipt')).toContainText(
      `${reference.inputHex.length / 2} B verified`,
    )
    const data = await record('Save full trace & projection', reference.name)
    expect(Buffer.from(data.input).toString('hex')).toEqual(reference.inputHex)
    expect(data.decoded).toEqual(data.input)
    const oracle = reference.entries.transformer
    expect(Buffer.from(data.wire).toString('hex')).toBe(oracle.hex)
    expect(data.arithmeticBits).toBe(oracle.bits)
    expect(data.idealBits).toBeCloseTo(oracle.ideal, 7)
    const rows = data.rows.map((row: SavedRow) => ({
      ...row,
      attention: row.attention.map((block) => block.flat()),
    }))
    expect(traceHash(rows)).toBe(reference.traceSha256)
  }
  await page.locator('.tour-nav a.primary').click()
  await expect(page.getByText('All 32 packets matched their inputs')).toBeVisible()
  for (const shuffle of [false, true]) {
    if (shuffle) await button(page, 'Shuffle the same eight samples').click()
    const set = await record(
      shuffle ? 'Save shuffled results' : 'Save all inputs, packets & measurements',
      shuffle ? 'shuffled' : 'grammar',
    )
    const ref = studies.experiments.find(
      (item) =>
        item.plan.pattern === 'grammar' &&
        item.plan.length === 192 &&
        Boolean(item.order) === shuffle,
    )
    if (!ref) throw new Error('Missing reference study')
    expect(set.plan).toEqual(ref.plan)
    expect(set.permutation?.order).toEqual(ref.order)
    expect(set.trials).toHaveLength(8)
    for (const [i, expected] of ref.rows.entries()) {
      const { input, packets } = set.trials[i]
      expect(createHash('sha256').update(Buffer.from(input.hex, 'hex')).digest('hex')).toBe(
        expected.inputSha256,
      )
      expect(packets).toHaveLength(4)
      for (const [j, point] of expected.packets.entries()) {
        const saved = packets[j]
        expect(saved.coder).toBe(point.coder)
        expect(Buffer.from(saved.wire.hex, 'hex').toString('base64')).toBe(point.base64)
        expect(saved.bits).toBe(point.bits)
        expect(saved.header).toBe(point.header)
        expect(saved.padding).toBe(point.padding)
      }
    }
  }
})
