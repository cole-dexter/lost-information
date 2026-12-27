import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { PNG } from 'pngjs'
import trials from '../docs/trials.json' with { type: 'json' }
import runs from '../docs/xeon-8370c.json' with { type: 'json' }
import gallery from '../public/arena/images.json' with { type: 'json' }
import chamber from '../public/chamber/chamber.json' with { type: 'json' }
import base from '../public/collection/images.json' with { type: 'json' }
import audio from '../public/sound/audio.json' with { type: 'json' }
import { matched, smallerBatch } from '../src/arena/metrics.ts'
import { follow } from '../src/mind/coding.ts'
import { continuation } from '../src/mind/continue.ts'
import { editByte, intervention } from '../src/mind/intervene.ts'
import { noiseSeries, stats } from '../src/mind/limits.ts'
import { readTransformer } from '../src/mind/transformer.ts'
import fixtures from './fixtures/mind.json' with { type: 'json' }

const guide = new Set(readFileSync('docs/experiments.md', 'utf8').split('\n'))
const format = (n: number) => n.toLocaleString('en-US')
function check(...parts: (string | number)[]) {
  const line = `| ${parts.join(' | ')} |`
  assert.ok(guide.has(line), `Recheck the measurement in docs/experiments.md\n${line}`)
}
const weights = readTransformer(readFileSync('public/mind/transformer.bin'))

test('the Chamber guide gives each packet cost, full-frame error and native RGB examples', () => {
  for (const item of chamber.items) {
    const name = item.id === 'tabby' ? 'Orange tabby' : 'Blue morpho'
    for (const stage of item.stages)
      check(
        name,
        stage.width,
        format(stage.condition.bytes),
        format(stage.condition.bytes + 4),
        ...stage.samples.map((s) => s.metrics.mae.toFixed(3)),
      )
    const [x, y] = item.id === 'tabby' ? [410, 204] : [626, 268]
    const folder = item.id === 'tabby' ? 'chamber' : 'collection'
    const rgb = (f: { file: string }) => {
      const { data, width } = PNG.sync.read(readFileSync(`public/${folder}/${f.file}`))
      const offset = (x + y * width) * 4
      return data.subarray(offset, offset + 3).join(' ')
    }
    check(name, `${x}, ${y}`, rgb(item.source), ...item.stages[0].samples.map((s) => rgb(s.output)))
    if (item.id === 'tabby') {
      const read = (file: string) => PNG.sync.read(readFileSync(`public/chamber/${file}`)).data
      const original = read(item.source.file)
      for (const { width, samples } of item.stages) {
        const { output, metrics } = samples[0]
        const decoded = read(output.file)
        const average = (r: number) => {
          let sum = 0
          for (let j = y - r; j <= y + r; j++)
            for (let i = x - r; i <= x + r; i++)
              for (let c = 0; c < 3; c++) {
                const k = 4 * (768 * j + i) + c
                sum += Math.abs(original[k] - decoded[k])
              }
          return (sum / (3 * (2 * r + 1) ** 2)).toFixed(3)
        }
        check(width, rgb(output), average(0), average(30), metrics.mae.toFixed(3))
      }
    }
  }
})

test('Arena examples compare matched packets and the actual overhead of each codec', () => {
  for (const [i, { quality, level, jpeg, learned }] of gallery.pairs.entries()) {
    const model = base.learned.levels[i]
    const size = model.wire.bytes
    const a = jpeg.bytes
    assert.ok(matched(a, size))
    const { firstSmallerAt } = smallerBatch(size, model.decoderTensorBytes, a)
    check(
      `Q${quality} / L${level}`,
      format(a),
      format(size),
      `${((Math.abs(a - size) * 100) / size).toFixed(2)}%`,
      `${jpeg.score.mae.toFixed(3)} / ${learned.mae.toFixed(3)}`,
      `${jpeg.score.ssim.toFixed(4)} / ${learned.ssim.toFixed(4)}`,
      firstSmallerAt ? format(firstSmallerAt) : 'Never',
    )
  }
  for (const c of audio.codecs) {
    const { mae, snr, lsd } = c.metrics
    check(
      c.id === 'encodec' ? 'EnCodec' : 'Opus',
      format(c.targetBps),
      format(c.packet.bytes),
      c.framing,
      ((8 * c.packet.bytes * audio.rate) / (1000 * audio.samples)).toFixed(3),
      mae.toFixed(2),
      snr.toFixed(2),
      lsd.toFixed(2),
    )
  }
})

test('CPU comparisons identify one real decoded channel in each unmodified gallery file', () => {
  const learned = [runs['q1.png'], runs['q4.png'], runs['q7.png']]
  for (const [i, row] of learned.entries()) {
    const level = base.learned.levels[i]
    const { x, y, display, measured } = row.example
    assert.equal(row.packetSha256, level.wire.sha256)
    assert.deepEqual(row.display, level.output)
    assert.notEqual(row.measured.rgbSha256, row.display.rgbSha256)
    const { data, width } = PNG.sync.read(readFileSync(`public/collection/${row.display.file}`))
    const k = 4 * (y * width + x)
    assert.deepEqual([...data.subarray(k, k + 3)], display)
    assert.equal(row.difference.channels, row.difference.absoluteSum)
    assert.equal(row.difference.max, 1)
    assert.equal(
      measured.reduce((n, v, j) => n + Math.abs(v - display[j]), 0),
      1,
    )
    check(
      level.quality,
      format(level.wire.bytes),
      row.difference.channels,
      `${x}, ${y}`,
      display.join(' '),
      measured.join(' '),
    )
  }
})

test('Anatomy examples reconcile the complete wire and the intervention on the blue sentence', () => {
  for (const f of fixtures) {
    const { bits, ideal, hex } = f.entries.transformer
    check(
      f.name,
      f.inputHex.length / 2,
      format(Number(ideal.toFixed(3))),
      format(bits),
      4 * hex.length - 64 - bits,
      hex.length / 2,
      hex.length * 4,
    )
  }
  const data = Buffer.from(fixtures[0].inputHex, 'hex')
  const changed = editByte(data, 24, 113)
  const a = follow(data, weights)
  const b = follow(changed, weights)
  const effect = intervention(a, b, 25, 24, 3, 0)
  for (const [text, run, p] of [
    ['space', a, effect.before],
    ['q', b, effect.after],
  ] as const) {
    const cdf = run.trace[25].cdf
    const byte = data[25]
    check(
      text,
      cdf[byte + 1] - cdf[byte],
      format(cdf[256]),
      `${(p * 100).toFixed(4)}%`,
      (-Math.log2(p)).toFixed(3),
      run.packet.wire.length,
    )
  }
  const guesses = continuation(data.subarray(0, 25), weights)
  assert.equal(String.fromCharCode(...guesses.map((g) => g.byte)), 'a little the')
})

test('Limits examples use all eight trials and the paired noise and shuffle controls', () => {
  const labels: Record<string, string> = {
    pulse: 'Repeat',
    grammar: 'Grammar',
    mixed: '50% replacement',
    uniform: 'Seeded bytes',
  }
  for (const { plan, rows, order, summary } of trials.experiments) {
    if (plan.length !== 192) continue
    const h = stats(rows.map((r) => r.entropy))
    check(
      labels[plan.pattern],
      order ? 'Shuffled' : 'Original',
      h.mean.toFixed(3),
      ...summary.map((s) => `${s.mean.toFixed(2)} ± ${s.sd.toFixed(2)}`),
    )
  }
  const models = { weights, mlp: readFileSync('public/collection/predictor.bin') }
  for (const { plan, trials } of noiseSeries(192, models)) {
    const lengths = trials.map((row) => row.packets.transformer.wire.length)
    const { mean, sd } = stats(lengths)
    check(
      `${plan.noise}%`,
      stats(trials.map((row) => row.replaced)).mean.toFixed(1),
      `${mean.toFixed(2)} ± ${sd.toFixed(2)}`,
      `${lengths.filter((n) => n < 192).length} / 8`,
    )
  }
})
