import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import results from '../docs/measurements.json' with { type: 'json' }
import { parseCollection } from '../src/collection.ts'

const guide = readFileSync('docs/science.md', 'utf8')
const rows = new Set(guide.split('\n').filter((line) => line.startsWith('| ')))
function check(...cells: (number | string)[]) {
  const row = `| ${cells.join(' | ')} |`
  assert.ok(rows.has(row), `Missing or out-of-date row in docs/science.md\n${row}`)
}
const format = (n: number) => n.toLocaleString('en-US')

test('the published rate, distortion and shared-model tables match measured packets', () => {
  function image(
    name: string,
    record: { packetBytes: number; bpp: number; mae: number; psnr: number | null },
  ) {
    check(
      name,
      format(record.packetBytes),
      record.bpp.toFixed(4),
      record.mae === 0 ? 0 : record.mae.toFixed(3),
      record.psnr?.toFixed(2) ?? '∞',
    )
  }
  image('Gzip of framed RGB', results.gzip)
  for (const jpeg of results.jpeg) {
    if (!('target' in jpeg)) image(`MozJPEG Q${jpeg.quality}`, jpeg)
  }
  for (const item of results.learned) image(`Learned level ${item.level}`, item)
  for (const item of results.conditionalGeneration) image(`Thumbnail + seed ${item.seed}`, item)

  const { learned } = parseCollection(
    JSON.parse(readFileSync('public/collection/images.json', 'utf8')),
  )
  for (const level of learned.levels) {
    const jpeg = results.jpeg.find(
      (entry) => 'target' in entry && entry.target === level.wire.bytes,
    )
    assert.ok(jpeg)
    check(
      level.quality,
      format(level.wire.bytes - learned.headerBytes),
      learned.headerBytes,
      format(level.decoderTensorBytes),
      format(level.checkpoint.bytes),
      `Q${jpeg.quality} · ${format(jpeg.packetBytes)} B`,
    )
  }
})

test('published text costs reconcile coded bits, termination, padding and headers', () => {
  for (const message of results.language.messages) {
    const { arithmeticBits, paddingBits, headerBytes, packetBytes } = message
    assert.equal(arithmeticBits + paddingBits + headerBytes * 8, packetBytes * 8)
    const estimate = message.idealBits.toLocaleString('en-US', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3,
    })
    check(
      message.preset,
      message.inputBytes,
      estimate,
      format(arithmeticBits),
      paddingBits,
      headerBytes * 8,
      packetBytes,
      message.gzipBytes,
    )
  }
})
