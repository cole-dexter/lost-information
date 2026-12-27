import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import chamber from '../../public/chamber/chamber.json' with { type: 'json' }
import { button, expect, image, noOverflow, saveFile, test } from './fixtures.ts'

const sha = (buffer: Buffer) => createHash('sha256').update(buffer).digest('hex')

test('the blind choice compares a measured patch and resets on a smaller condition', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(new URL(r.url()).pathname))
  await page.goto('/#chamber')
  const result = page.locator('.crop-question [role=status]')
  await expect(button(page, 'Pick 17')).toBeVisible()
  await expect(image(page, 'Nose crop, original')).toHaveCount(0)
  expect(requests).not.toContain('/chamber/tabby.png')
  await button(page, 'Pick 17').press('Enter')
  await expect(result).toBeFocused()
  await expect(result).toContainText('You picked seed 17.')
  await expect(result).toContainText('closer on average')
  await expect(image(page, 'Nose crop, original')).toBeVisible()
  expect(requests.filter((x) => x === '/chamber/tabby.png')).toHaveLength(1)
  const detail = page.getByRole('combobox', { name: 'Detail', exact: true })
  await detail.selectOption('2')
  await expect(image(page, 'Whiskers crop, original')).toBeVisible()
  await expect(result).not.toContainText('You picked')
  await button(page, 'Hide reference and compare again').press('Enter')
  await expect(button(page, 'Pick 17')).toBeFocused()
  await expect(image(page, 'Whiskers crop, original')).toHaveCount(0)
  await button(page, 'Pick 83').click()
  await expect(result).toContainText('You picked seed 83.')
  await page.getByRole('slider', { name: 'Retained width' }).press('ArrowLeft')
  await expect(page.locator('.retained')).toContainText('96 × 72')
  await expect(button(page, 'Reveal original')).toBeVisible()
  await expect(image(page, 'Original')).toHaveCount(0)
  await expect(result).not.toContainText('You picked')
  await page.getByRole('combobox', { name: 'Left', exact: true }).selectOption('1')
  await expect(image(page, 'Seed 83')).toBeVisible()
  await expect(page.locator('.label-right')).toHaveText('Seed 17')
  await button(page, 'Sculpture').click()
  await expect(page.locator('.sculpture')).toHaveAttribute('data-render', 'webgl')
  await page.getByRole('combobox', { name: 'Object', exact: true }).selectOption('2')
  await expect(page.locator('.object-view .caption')).toContainText('Seed 241')
  await expect(page.locator('.object-view .turntable')).toHaveAccessibleDescription(
    /Seed 241 reconstruction of the orange tabby from a 96-pixel-wide thumbnail/,
  )
  await button(page, 'Fold to packet').press('Enter')
  await expect(page.locator('.sculpture.packed')).toBeVisible()
  await expect(page.locator('.object-view .caption')).toContainText('14,260 B sent')
  await button(page, 'Show reconstruction').press('Enter')
  await expect(page.locator('.sculpture.packed')).toHaveCount(0)
  await button(page, 'Eye light').click()
  await expect(page.locator('.coordinate')).toHaveText('X 190 · Y 62')
  await button(page, 'Reveal original').click()
  await expect(image(page, 'Eye light crop, original')).toBeVisible()
  await page.setViewportSize({ width: 320, height: 640 })
  await noOverflow(page)
  await button(page, 'Blue morpho').press('Enter')
  await expect(button(page, 'Blue morpho')).toBeFocused()
  await expect(image(page, 'Seed 83')).toBeVisible()
  await expect(image(page, 'Original')).toHaveCount(0)
})

test('holding a seed fixed across widths distinguishes one pixel from the whole photograph', async ({
  page,
}, info) => {
  const paths: string[] = []
  page.on('request', (r) => paths.push(new URL(r.url()).pathname))
  await page.goto('/')
  await button(page, 'Exhibits').click()
  await button(page, 'Jump to rooms 06–09').click()
  await page.getByRole('dialog').locator('[href="#chamber"]').press('Enter')
  await expect(button(page, 'Pick 17')).toBeVisible()
  const open = page.locator('summary').filter({ hasText: 'one seed across' })
  await expect(open).toHaveCount(0)
  await button(page, 'Pick 17').press('Enter')
  await expect(open).toBeVisible()
  expect(paths.filter((s) => /tabby-(96|48)/.test(s))).toEqual([])
  await open.press('Enter')
  const result = page.locator('.width-study')
  await expect(result.locator('.best-error')).toHaveText('MAE 4.667')
  await expect(result.getByRole('status')).toContainText('96 px is closest')
  expect(paths.filter((s) => /tabby-(96|48)-/.test(s)).sort()).toEqual([
    '/chamber/tabby-48-17.png',
    '/chamber/tabby-96-17.png',
  ])
  const save = async () => {
    const file = await saveFile(page, 'Save width comparison')
    await writeFile(info.outputPath(file.file), file.bytes)
    return JSON.parse(file.bytes.toString())
  }
  const data = await save()
  expect(data.closest).toEqual([96])
  expect(data.crop.rgb).toEqual([139, 58, 45])
  expect(data.widths.map((row: { bytes: number }) => row.bytes)).toEqual([52235, 14260, 4012])
  const count = paths.length
  await button(page, 'Crop').click()
  await expect(result.locator('.best-error')).toHaveText('MAE 5.784')
  await button(page, 'Whole image').click()
  await expect(result.locator('.best-error')).toHaveText('MAE 6.485')
  await expect(result.getByRole('status')).toContainText('192 px is closest')
  expect(paths).toHaveLength(count)
  await page.setViewportSize({ width: 320, height: 640 })
  await noOverflow(page)
  await page.getByRole('combobox', { name: 'Fixed seed' }).selectOption('241')
  await expect(image(page, 'Nose from 96 px, seed 241')).toBeVisible()
  await page.getByRole('combobox', { name: 'Detail', exact: true }).selectOption('1')
  await expect(image(page, 'Eye light from 48 px, seed 241')).toBeVisible()
  await expect(result).toContainText('RGB 13 3 14')
  expect((await save()).seed).toBe(241)
  await noOverflow(page)
  await button(page, 'Hide original').click()
  await expect(result).toHaveCount(0)
  await expect(open).toHaveCount(0)
})

test('every exported seed packet has only the seed and the selected, byte-identical condition', async ({
  page,
}, info) => {
  test.slow()
  await page.goto('/#chamber')
  const all = new Set<string>()
  for (const item of chamber.items) {
    await button(page, item.id === 'tabby' ? 'Orange tabby' : 'Blue morpho').click()
    for (const stage of item.stages) {
      await button(page, `${stage.width} px`).click()
      await expect(button(page, 'Reveal original')).toBeVisible()
      const { bytes: condition } = await saveFile(page, 'Save condition')
      expect(sha(condition)).toBe(stage.condition.sha256)
      for (const [i, record] of stage.samples.entries()) {
        if (i === 2)
          await page.getByRole('combobox', { name: 'Right', exact: true }).selectOption('2')
        const packet = await saveFile(page, `Packet ${record.seed}`)
        expect(packet.bytes.length).toBe(4 + stage.condition.bytes)
        expect(packet.bytes.readUInt32BE(0)).toBe(record.seed)
        expect(packet.bytes.subarray(4).equals(condition)).toBe(true)
        expect(sha(packet.bytes)).toBe(record.wire)
        all.add(sha(packet.bytes))
        await writeFile(info.outputPath(packet.file), packet.bytes)
      }
      await button(page, 'Reveal original').click()
      await expect(image(page, 'Original')).toBeVisible()
      await expect(page.locator('.wing-chamber')).toContainText('Original vs 241')
      await button(page, 'Switch to other seed').click()
      await expect(image(page, 'Seed 17')).toBeVisible()
      await page.locator('summary').filter({ hasText: 'Model, two seeds' }).click()
      const record = await saveFile(page, 'Save record')
      await writeFile(info.outputPath(record.file), record.bytes)
      const data = JSON.parse(record.bytes.toString())
      expect(data.stage).toEqual(stage)
      expect(data.version).toBe(1)
      expect(data.wireBytes).toBe(condition.length + 4)
      expect(data.crop.side).toBe(61)
      expect(data.crop.errors.first).toBeGreaterThan(0)
      expect(data.shown).toEqual([241, 17])
      expect(data.model).toBe('CompVis/ldm-super-resolution-4x-openimages')
      expect(data.runtime).toMatchObject({
        dtype: 'float32',
        torch: '2.13.0+cpu',
        processor: 'Intel Xeon Platinum 8370C',
        threads: 4,
        interopThreads: 1,
      })
      await button(page, 'Hide original').click()
      await page.getByRole('combobox', { name: 'Left', exact: true }).selectOption('0')
      await page.getByRole('combobox', { name: 'Right', exact: true }).selectOption('1')
    }
  }
  expect(all.size).toBe(18)
})
