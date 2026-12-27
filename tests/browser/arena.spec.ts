import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import type { Page } from '@playwright/test'
import replication from '../../docs/xeon-8370c.json' with { type: 'json' }
import arena from '../../public/arena/images.json' with { type: 'json' }
import collection from '../../public/collection/images.json' with { type: 'json' }
import audio from '../../public/sound/audio.json' with { type: 'json' }
import { unpack } from '../../tools/unpack.ts'
import { button, expect, image, noOverflow, saveFile, test } from './fixtures.ts'

async function download(page: Page, name: string, dir: string, file: string) {
  const data = await saveFile(page, name)
  expect(data.file).toBe(file)
  expect(data.bytes.equals(readFileSync(`public/${dir}/${file}`))).toBe(true)
  writeFileSync(test.info().outputPath(file), data.bytes)
}
const option = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true })
async function report(page: Page, prefix = '') {
  const { file, bytes } = await saveFile(page, 'Save measurements')
  const info = JSON.parse(bytes.toString('utf8'))
  expect(file).toBe(`arena-${info.medium}.json`)
  expect(info.version).toBe(1)
  for (const [path, hash] of Object.entries(info.dependencies)) {
    expect(
      createHash('sha256')
        .update(readFileSync(`public/${path}`))
        .digest('hex'),
    ).toBe(hash)
  }
  writeFileSync(test.info().outputPath(prefix + file), bytes)
  return info
}

test('image budget, packet pairs, reference views and exact readback', async ({ page }) => {
  await page.goto('/#arena')
  const pair = option(page, 'Packet pair')
  const initial = await report(page, 'initial-')
  expect(initial.error).toBe('1 − SSIM-8')
  expect(initial.itemsPerModel).toBeNull()
  await button(page, 'Inspect the pair').click()
  await expect(page.locator('.arena-pair')).toBeFocused()
  for (const [i, entry] of arena.pairs.entries()) {
    await pair.selectOption(String(i))
    await expect(image(page, `JPEG Q${entry.quality}`)).toBeVisible()
    const level = collection.learned.levels[i]
    await download(page, 'Save JPEG', 'arena', entry.jpeg.file)
    await download(page, 'Save MIF1', 'collection', level.wire.file)
    expect(Math.abs(entry.jpeg.bytes / level.wire.bytes - 1)).toBeLessThanOrEqual(0.05)
  }
  const inspection = option(page, 'Inspection')
  await inspection.selectOption('jpeg')
  await expect(image(page, 'Original')).toBeVisible()
  await button(page, 'Difference').click()
  await expect(image(page, 'Absolute RGB difference times 6')).toBeVisible()
  await inspection.selectOption('learned')
  await button(page, 'Pictures').click()
  await expect(image(page, 'Learned L7')).toBeVisible()
  await option(page, 'Error').selectOption('mae')
  await button(page, 'Include weights').click()
  await page.getByRole('slider', { name: 'Items per model' }).press('Home')
  const frame = await report(page)
  expect(frame.decoderComparisons[0].firstSmallerAt).toBe(19483)
  await page.locator('summary').filter({ hasText: 'smaller packets' }).click()
  const savings = page.getByRole('table', { name: /Packet savings/ })
  await expect(savings).toContainText('19,483')
  await expect(savings).toContainText('Never')
  await expect(savings).toContainText('-6,078,228')
  await page.getByRole('slider', { name: 'Items per model' }).press('End')
  await expect(savings).toContainText('3,113,921,460')
  expect((await report(page, 'batch-')).itemsPerModel).toBe(10_000_000)
  expect(frame.itemsPerModel).toBe(1)
  expect(frame.points).toHaveLength(7)
  expect(frame.error).toBe('MAE')
  expect(frame.source).toBe(collection.source.rgbSha256)
  for (const p of frame.points) expect(p.amount).toBe(p.wire + p.weights)
  await pair.selectOption('-1')
  const { bytes } = await saveFile(page, 'Save RGB gzip')
  const unpacked = gunzipSync(bytes)
  expect(bytes).toHaveLength(arena.gzip.bytes)
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(arena.gzip.sha256)
  writeFileSync(test.info().outputPath('morpho.rgb.gz'), bytes)
  expect(unpacked.readUInt16BE(0)).toBe(768)
  expect(unpacked.readUInt16BE(2)).toBe(576)
  expect(createHash('sha256').update(unpacked.subarray(4)).digest('hex')).toBe(frame.source)
})

test('a second CPU run identifies a real RGB sample without changing the gallery pixels', async ({
  page,
}) => {
  await page.goto('/')
  await page.locator('.index-bar [href="#arena"]').click()
  const pair = option(page, 'Packet pair')
  const observations = [replication['q1.png'], replication['q4.png'], replication['q7.png']]
  for (const [i, row] of observations.entries()) {
    if (i === 2) await page.setViewportSize({ width: 320, height: 640 })
    await pair.selectOption(String(i))
    const fold = page.locator('details').filter({ hasText: 'Can two computers disagree?' })
    await fold.locator('summary').click()
    await expect(fold).toContainText(`${row.difference.channels} of the 1,327,104`)
    await expect(fold).toContainText(`RGB ${row.example.measured.join(' ')}`)
    if (i === 0) {
      const cpu = await saveFile(page, 'Save CPU comparison')
      expect(cpu.file).toBe('xeon-8370c.json')
      expect(cpu.bytes).toEqual(readFileSync('docs/xeon-8370c.json'))
    }
    await button(page, 'Find this pixel').press('Enter')
    await expect(button(page, 'Hide RGB')).toBeFocused()
    await expect(page.locator('.coordinate')).toHaveText(`X ${row.example.x} · Y ${row.example.y}`)
    await expect(page.locator('.pixel-data b').last()).toHaveText(row.example.display.join(' '))
    await expect(option(page, 'Inspection')).toHaveValue('learned')
    await noOverflow(page)
  }
})

test('all four matched speech pairs and the FLAC baseline export only their actual packets', async ({
  page,
}) => {
  await page.goto('/#arena')
  await button(page, 'Audio').click()
  const pair = option(page, 'Audio pair')
  const { points, source } = await report(page)
  expect(source).toBe(audio.source.sha256)
  expect(points).toHaveLength(9)
  for (let i = 0; i < 4; i++) {
    await pair.selectOption(String(i))
    const neural = audio.codecs[2 * i].packet
    const opus = audio.codecs[2 * i + 1].packet
    await expect(page.locator('.transport')).toBeVisible()
    await download(page, 'Save Opus', 'sound', opus.file)
    await download(page, 'Save MEC1', 'sound', neural.file)
    expect(Math.abs(opus.bytes / neural.bytes - 1)).toBeLessThanOrEqual(0.05)
    expect(points[2 * i].wire).toBe(neural.bytes)
    expect(points[2 * i].rate).toBeCloseTo((neural.bytes * 8) / 2970, 8)
    expect(points[2 * i + 1].rate).toBeCloseTo((opus.bytes * 8) / 2970, 8)
  }
  await pair.selectOption('-1')
  await expect(page.getByText('FLAC matched the original PCM')).toBeVisible()
  await option(page, 'Error').selectOption('mae')
  await button(page, 'Include weights').click()
  const priced = await report(page, 'batch-')
  expect(priced.selected).toBe(8)
  expect(priced.itemsPerModel).toBe(1000)
  expect(priced.decoderComparisons[0].firstSmallerAt).toBe(1_465_402)
  await download(page, 'Save FLAC', 'sound', audio.lossless.packet.file)
  await page.locator('summary').filter({ hasText: 'How to read the sound' }).click()
  await download(page, 'Save recording', 'sound', audio.source.file)
  await noOverflow(page)
})

type Listen = {
  played: { at: number; left: number; right: number; frames: number; rate: number }[]
  closed: number
}
declare global {
  interface Window {
    testAudio: Listen
  }
}
test('Web Audio plays the selected PCM, seeks, pauses and cleans up its sources', async ({
  page,
}) => {
  await page.addInitScript(() => {
    // Instrument the native calls while leaving playback and the audio clock intact.
    window.testAudio = { played: [], closed: 0 }
    const begin = AudioBufferSourceNode.prototype.start,
      close = AudioContext.prototype.close
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      const b = this.buffer
      if (b)
        window.testAudio.played.push({
          at: offset ?? 0,
          left: b.getChannelData(0)[34567] * 32768,
          right: b.getChannelData(1)[34567] * 32768,
          frames: b.length,
          rate: b.sampleRate,
        })
      begin.call(this, when, offset, duration)
    }
    AudioContext.prototype.close = function () {
      window.testAudio.closed++
      return close.call(this)
    }
  })
  await page.goto('/#arena')
  await button(page, 'Audio').click()
  const play = button(page, 'Play recording'),
    pause = button(page, 'Pause recording')
  await expect(play).toBeVisible()
  expect(await page.evaluate(() => window.testAudio)).toEqual({ played: [], closed: 0 })
  const clock = page.getByRole('slider', { name: 'Playback position' })
  await clock.press('PageUp')
  await expect(clock).toHaveAttribute('aria-valuetext', /0\.[1-9]/)
  await play.click()
  await expect(pause).toBeVisible()
  await button(page, 'Opus').click()
  await button(page, 'Original').click()
  await pause.click()
  const { played } = await page.evaluate(() => window.testAudio)
  expect(played.length).toBe(3)
  for (const [i, file] of ['encodec-6.wav', 'opus-6.wav', 'voice.wav'].entries()) {
    const wav = readFileSync(`public/sound/${file}`)
    const at = 44 + 34567 * 4
    expect(played[i]).toMatchObject({
      left: wav.readInt16LE(at),
      right: wav.readInt16LE(at + 2),
      frames: 142560,
      rate: 48000,
    })
    expect(played[i].at).toBeGreaterThanOrEqual(i === 0 ? 0.1 : played[i - 1].at)
  }
  await button(page, 'Return to start').click()
  await expect(clock).toHaveValue('0')
  await play.click()
  await button(page, 'Field notes').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await button(page, 'Close').click()
  await expect(play).toBeVisible()
  await play.click()
  await button(page, 'Text').click()
  await expect.poll(() => page.evaluate(() => window.testAudio.closed)).toBe(1)
})

test('custom UTF-8 exported by every text point round-trips in the standalone CLI reader', async ({
  page,
}) => {
  await page.goto('/#arena')
  await button(page, 'Text').click()
  await button(page, 'Try your own').click()
  const input = '千里の道も · 🌒 · é · é\nAll four packets.'
  await page.getByRole('textbox').fill(input)
  await button(page, 'Use this text').click()
  await expect(page.locator('.arena-message')).toHaveText(input)
  const info = await report(page)
  expect(info.source).toBe('Private local text')
  expect(JSON.stringify(info)).not.toContain('千里')
  expect(info.raw).toBe(Buffer.byteLength(input))
  for (const [i, name] of ['Gzip', 'Adaptive pairs', 'Byte network', 'Transformer'].entries()) {
    await option(page, 'Selected point').selectOption(String(i))
    await expect(page.locator('.receipt h3')).toHaveText(name)
    const { file, bytes } = await saveFile(page, 'Save packet')
    expect(bytes).toHaveLength(info.points[i].wire)
    expect(Buffer.from(unpack(file, Uint8Array.from(bytes))).toString('utf8')).toBe(input)
    writeFileSync(test.info().outputPath(file), bytes)
  }
})
