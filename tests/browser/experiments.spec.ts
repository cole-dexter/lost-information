import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { PNG } from 'pngjs'
import { expandText } from '../../src/codec/arithmetic.ts'
import { PASSAGE } from '../../src/codec/language.ts'
import { predictor } from '../../src/codec/predictor.ts'
import {
  button,
  drag,
  expect,
  image,
  link,
  noOverflow,
  packet,
  saveFile,
  test,
} from './fixtures.ts'

test('quality, budget, exact wipes, magnification and image downloads', async ({ page }) => {
  await page.goto('/#lossy')
  await packet(page, 6110)
  const quality = page.getByRole('slider', { name: 'JPEG quality' })
  await quality.press('End')
  for (let i = 0; i < 5; i++) await quality.press('ArrowLeft')
  await packet(page, 190218)
  await expect(image(page, 'JPEG · Q95')).toBeVisible()
  const divider = page.getByRole('slider', { name: 'Comparison divider' })
  await drag(page, divider, 0.5, 0.74)
  await expect.poll(() => divider.inputValue().then(Number)).toBeCloseTo(74, 0)
  await divider.press('End')
  await expect(divider).toHaveAttribute('aria-valuetext', '100% Source, 0% JPEG · Q95')
  await divider.press('Home')
  await expect(divider).toHaveAttribute('aria-valuetext', '0% Source, 100% JPEG · Q95')
  await button(page, '8× · Magnify 8 times').click()
  const locator = button(page, 'Move detail area with pointer or arrow keys')
  const x = await locator.locator('span').evaluate((el) => el.style.left)
  await locator.press('ArrowLeft')
  expect(await locator.locator('span').evaluate((el) => el.style.left)).not.toBe(x)
  await button(page, 'Difference').click()
  await page.getByRole('combobox', { name: 'Difference gain' }).selectOption('16')
  await expect(image(page, 'Absolute RGB difference times 16')).toBeVisible()
  await button(page, 'Byte target').click()
  const target = page.getByRole('slider', { name: 'JPEG target in bytes' })
  await target.press('Home')
  await expect(page.locator('.kicker')).toHaveText(/Q1$/)
  await expect(button(page, 'Measurements')).toBeEnabled()
  await button(page, 'Measurements').click()
  const json = JSON.parse((await saveFile(page, 'Save data · JSON')).bytes.toString())
  const jpg = await saveFile(page, 'Save packet')
  expect(json.quality).toBe(1)
  expect(json.encoding.encode.quality).toBe(1)
  expect(json.encoding.encode.progressive).toBe(true)
  expect(json.encoding.library).toBe('@jsquash/jpeg 1.6.0')
  expect(json.targetBytes).toBe(1000)
  expect(json.payloadBytes).toBeGreaterThan(1000)
  expect(jpg.bytes.length).toBe(json.payloadBytes)
  expect(jpg.bytes.readUInt16BE(0)).toBe(0xffd8)
  expect(jpg.file).toBe('museum-lossy-q1.jpg')
  await button(page, 'Close').click()
  await button(page, 'Sculpture').click()
  await target.press('ArrowRight')
  await expect(page.locator('.sculpture')).toHaveClass(/packed/)
  await expect(button(page, 'Measurements')).toBeEnabled()
  await button(page, 'Decoded').click()
  await button(page, 'Source').click()
  await button(page, 'Compare').click()
  await expect(image(page, 'Source')).toBeVisible()
  await page.getByRole('link', { name: 'Previous exhibit' }).click()
  await packet(page, 1066779)
  await button(page, 'Measurements').click()
  const { bytes, file } = await saveFile(page, 'Save packet')
  expect(file).toBe('museum-lossless.rgb.gz')
  expect(bytes.length).toBe(1066779)
  const raw = gunzipSync(bytes)
  expect(raw.length).toBe(1327108)
  expect(raw.readUInt16BE(0)).toBe(768)
  expect(raw.readUInt16BE(2)).toBe(576)
})

test('changing photo during a difference view never mixes incompatible rasters', async ({
  page,
}) => {
  await page.goto('/#lossy')
  await packet(page, 6110)
  await button(page, 'Difference').click()
  const files = page.locator('input[type=file]')
  const png = new PNG({ width: 41, height: 53 })
  png.data.fill(0)
  const transparent = PNG.sync.write(png)
  await files.setInputFiles({ name: 'do-not-send.png', mimeType: 'image/png', buffer: transparent })
  await expect(page.locator('.privacy')).toContainText('41 × 53')
  await expect(button(page, 'Measurements')).toBeEnabled()
  await expect(image(page, 'Absolute RGB difference times 6')).toHaveAttribute('width', '41')
  await page.getByRole('link', { name: 'Previous exhibit' }).click()
  await expect(page.getByText('All 6,519 RGB bytes match')).toBeVisible()
  await button(page, 'Measurements').click()
  const raw = gunzipSync((await saveFile(page, 'Save packet')).bytes)
  expect(raw.subarray(4).every((b) => b === 255)).toBe(true)
  await button(page, 'Close').click()
  await button(page, 'Restore butterfly').click()
  await packet(page, 1066779)
  await files.setInputFiles({
    name: 'markup.png',
    mimeType: 'image/png',
    buffer: Buffer.from('<svg></svg>'),
  })
  await expect(page.getByRole('alert')).toContainText('JPEG or PNG')
  await files.setInputFiles({
    name: 'large.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.alloc(12 * 1024 * 1024 + 1),
  })
  await expect(page.getByRole('alert')).toContainText('12 MiB')
  await files.setInputFiles('assets/original/morpho.jpg')
  await expect(page.locator('.privacy')).toContainText('768 × 576')
  await expect(button(page, 'Restore butterfly')).toBeEnabled()
  await link(page, 'Next · Lossy').click()
  await expect(page.locator('.privacy')).toContainText('Local photo')
  await link(page, 'Next · Learned').click()
  await packet(page, 18961)
  await expect(page.getByText('Local photo')).toHaveCount(0)
})

test('matched-rate JPEG, learned packet, identical retained condition and seed swap', async ({
  page,
}) => {
  let thumbnailRequests = 0
  page.on('request', (request) => {
    if (request.url().endsWith('/collection/condition.png')) thumbnailRequests++
  })
  await page.goto('/#learned')
  await packet(page, 18961)
  const peer = page.getByRole('combobox', { name: 'Compare with' })
  await peer.selectOption('jpeg')
  await expect(image(page, 'JPEG · Q29')).toBeVisible()
  await expect(page.getByText(/JPEG achieved 18,692 B/)).toBeVisible()
  await button(page, 'Measurements').click()
  const learned = await saveFile(page, 'Save packet')
  expect(learned.bytes.equals(readFileSync('public/collection/q4.mif'))).toBe(true)
  const reference = await saveFile(page, 'Reference PNG', true)
  const output = await saveFile(page, 'Output PNG', true)
  expect(reference.bytes.equals(readFileSync('public/collection/reference.png'))).toBe(true)
  expect(output.bytes.equals(readFileSync('public/collection/q4.png'))).toBe(true)
  expect(output.file).toBe('museum-learned-q4.png')
  const record = JSON.parse((await saveFile(page, 'Save data · JSON')).bytes.toString())
  expect(record.codec.level.quality).toBe(4)
  expect(record.runtime.torch).toBe('2.13.0+cpu')
  expect(record.sourceComparison.mae).toBeCloseTo(3.91632682894, 8)
  expect(record.additionalComparison.left).toBe('JPEG · Q29')
  await button(page, 'Close').click()
  await link(page, 'Next · Generative').click()
  await packet(page, 51199)
  for (const seed of [17, 83, 241]) {
    await button(page, String(seed)).click()
    await expect(image(page, `Seed ${seed}`)).toBeVisible()
    await packet(page, 51199)
    await button(page, 'Measurements').click()
    const sample = await saveFile(page, 'Save packet')
    const displayCopy = await saveFile(page, 'Output PNG', true)
    expect(displayCopy.bytes.equals(readFileSync(`public/collection/seed-${seed}.png`))).toBe(true)
    const metadata = JSON.parse((await saveFile(page, 'Save data · JSON')).bytes.toString())
    expect(sample.bytes.readUInt32BE(0)).toBe(seed)
    expect(sample.bytes.subarray(4).equals(readFileSync('public/collection/condition.png'))).toBe(
      true,
    )
    expect(metadata.generation.seed).toBe(seed)
    expect(metadata.generation.version).toBe('0.43.0')
    expect(metadata.runtime.device).toBe('cpu')
    expect(metadata.payloadBytes).toBe(51199)
    await button(page, 'Close').click()
  }
  await button(page, '8× · Magnify 8 times').click()
  await peer.selectOption('learned')
  await expect(image(page, 'Learned · 7')).toBeVisible()
  await expect(page.locator('.peer')).toContainText('Learned packet 62,993 B')
  await peer.selectOption('jpeg')
  await expect(image(page, 'JPEG · Q76')).toBeVisible()
  await expect(page.locator('.peer')).toContainText('JPEG achieved 50,911 B')
  await expect(button(page, '8× · Magnify 8 times')).toHaveAttribute('aria-pressed', 'true')
  await peer.selectOption('condition')
  await expect(image(page, 'Thumbnail · nearest')).toBeVisible()
  await peer.selectOption('0')
  await expect(page.locator('.peer')).toHaveText(/Seed 17 vs Seed 241/)
  await button(page, '17').click()
  await expect(page.locator('.peer')).toHaveText(/Seed 241 vs Seed 17/)
  await expect(peer).toHaveValue('2')
  await button(page, 'Difference').click()
  await expect(image(page, 'Absolute RGB difference times 6')).toBeVisible()
  await button(page, 'Sculpture').click()
  await button(page, 'Packed').click()
  await button(page, 'Generated').click()
  await expect(button(page, 'Generated')).toHaveAttribute('aria-pressed', 'true')
  expect(thumbnailRequests).toBe(1)
})

test('message bytes, probabilities, UTF-8 boundaries and independent packet recovery', async ({
  page,
}) => {
  await page.goto('/#language')
  await packet(page, 45)
  await expect(page.locator('.prediction')).toContainText('80.6%')
  await button(page, 'Previous byte').click()
  await button(page, 'Next byte').click()
  await button(page, 'Measurements').click()
  const arithmetic = await saveFile(page, 'Arithmetic stream')
  const gzip = await saveFile(page, 'Gzip')
  const record = JSON.parse((await saveFile(page, 'Byte data · JSON')).bytes.toString())
  const network = predictor(readFileSync('public/collection/predictor.bin'))
  expect(new TextDecoder().decode(expandText(arithmetic.bytes, network))).toBe(PASSAGE)
  expect(gunzipSync(gzip.bytes).toString()).toBe(PASSAGE)
  expect(record.arithmeticBits + record.paddingBits + 8 * record.headerBytes).toBe(
    8 * record.wireBytes,
  )
  expect(record.format).toBe('MLA1')
  expect(record.modelFormat).toBe('MLM1')
  expect(record.symbols).toHaveLength(112)
  await button(page, 'Close').click()
  await button(page, 'Your text').click()
  const input = page.getByRole('textbox')
  await input.fill('')
  await expect(page.getByText('Type a message to explore its bytes.')).toBeVisible()
  await packet(page, 9)
  await input.fill('🦋é')
  await expect(page.getByText('6 / 512 UTF-8 bytes · Local only')).toBeVisible()
  await input.fill(`x${'🦋'.repeat(129)}`)
  await expect(page.getByRole('alert')).toContainText('512-byte limit')
  await expect(input).toHaveValue(`x${'🦋'.repeat(127)}`)
  await expect(page.getByText('509 / 512 UTF-8 bytes · Local only')).toBeVisible()
  await noOverflow(page)
})
