import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { PNG } from 'pngjs'
import gallery from '../public/arena/images.json' with { type: 'json' }
import chamber from '../public/chamber/chamber.json' with { type: 'json' }
import base from '../public/collection/images.json' with { type: 'json' }
import audio from '../public/sound/audio.json' with { type: 'json' }
import { arenaScene, audioMatch, compare, imageMatch, textMatch } from '../src/arena/frontier.ts'
import { parseAudio, parseImages } from '../src/arena/records.ts'
import { comparePatch, cropError, inspectCrop, patch, SIDE } from '../src/chamber/crop.ts'
import { CHAMBER_SHA, parseChamber, seeds } from '../src/chamber/records.ts'
import { grids, resize, retained } from '../src/chamber/retained.ts'
import { fromImageData, measure, packSeed, raster } from '../src/codec/pixels.ts'
import { type ImageFile, parseCollection } from '../src/collection.ts'
import { boundedText, CODERS, code, cost, follow, PHRASES } from '../src/mind/coding.ts'
import { experiment } from '../src/mind/limits.ts'
import { exportStudy, observations, strands } from '../src/mind/ribbons.ts'
import { constellation, look, ranking, span, traceRecord } from '../src/mind/trace.ts'
import { readTransformer } from '../src/mind/transformer.ts'
import { arc, pick, project, ring } from '../src/wings/volume.ts'

const model = readFileSync('public/mind/transformer.bin')
const models = {
  weights: readTransformer(model),
  mlp: readFileSync('public/collection/predictor.bin'),
}
const encode = (s: string) => new TextEncoder().encode(s)
const digest = (d: Uint8Array) => createHash('sha256').update(d).digest('hex')
const collection = parseCollection(base)
const near = (a: number, b: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`)
function photo(asset: ImageFile) {
  const folder = /^(?:condition|reference|seed-[0-9]+)\.png$/.test(asset.file)
    ? 'collection'
    : 'chamber'
  const png = readFileSync(`public/${folder}/${asset.file}`)
  assert.equal(png.length, asset.bytes)
  assert.equal(digest(png), asset.sha256)
  const { data, width, height } = PNG.sync.read(png)
  const frame = fromImageData({
    width,
    height,
    data: new Uint8ClampedArray(data),
    colorSpace: 'srgb',
  })
  assert.equal(digest(frame.rgb), asset.rgbSha256)
  return { png, frame }
}

test('the blind choice is measured on exactly the same native square for both candidates', () => {
  const { items } = parseChamber(chamber, collection)
  const ref = photo(items[0].source).frame
  const selected = patch(ref, 410, 204)
  const middle = 3 * ((SIDE * SIDE - 1) / 2)
  assert.deepEqual([...selected.rgb.subarray(middle, middle + 3)], [139, 58, 45])
  assert.throws(() => patch(ref, 0, 0))
  assert.throws(() => patch(ref, 767, 575))
  assert.throws(() => patch(ref, 410.5, 200))
  const [a, b] = items[0].stages[0].samples.map((s) => photo(s.output).frame)
  const { first, second, best } = comparePatch(selected, patch(a, 410, 204), patch(b, 410, 204))
  const exact = (source: typeof ref) => {
    let sum = 0
    for (let y = 174; y <= 234; y++)
      for (let x = 380; x <= 440; x++)
        for (let c = 0; c < 3; c++) {
          const at = (y * 768 + x) * 3 + c
          sum += Math.abs(ref.rgb[at] - source.rgb[at])
        }
    return sum / (61 * 61 * 3)
  }
  assert.equal(first, exact(a))
  assert.equal(second, exact(b))
  assert.equal(best, first < second ? 0 : 1)
  assert.equal(comparePatch(selected, selected, selected).best, null)
})

test('a single seed can minimize the center pixel error at a different width than the full image', () => {
  const {
    items: [cat],
  } = parseChamber(chamber, collection)
  const original = inspectCrop(photo(cat.source).frame, 410, 204)
  assert.deepEqual(original.rgb, [139, 58, 45])
  const series = cat.stages.map((stage) => {
    const sample = stage.samples[0]
    assert.equal(sample.seed, 17)
    const view = inspectCrop(photo(sample.output).frame, 410, 204)
    return { width: stage.width, whole: sample.metrics.mae, ...cropError(original, view) }
  })
  assert.deepEqual(
    series.map((x) => x.pixel),
    [46 / 3, 14 / 3, 99 / 3],
  )
  assert.deepEqual(
    series.map((x) => x.square.toFixed(3)),
    ['5.784', '8.091', '18.102'],
  )
  assert.deepEqual(
    series.map((x) => x.whole.toFixed(3)),
    ['6.485', '8.265', '12.242'],
  )
})

test('all retained grids, lifted RGB inputs, seeded packets, outputs and scores agree with the pins', () => {
  const pinned = readFileSync('public/chamber/chamber.json')
  assert.equal(digest(pinned), CHAMBER_SHA)
  const { items, original, model } = parseChamber(chamber, collection)
  assert.equal(model.steps, 50)
  const tabby = readFileSync('assets/original/tabby.jpg')
  assert.equal(tabby.length, original.bytes)
  assert.equal(digest(tabby), original.sha256)
  const outputs = new Set<string>()
  for (const item of items) {
    const source = photo(item.source).frame
    assert.deepEqual([source.width, source.height], [768, 576])
    const high = photo(item.stages[0].condition).frame
    for (const [j, stage] of item.stages.entries()) {
      const { png, frame } = photo(stage.condition)
      assert.equal(frame.width, grids[j])
      assert.equal(frame.height, (stage.width * 3) / 4)
      assert.deepEqual(retained(source, stage.width), frame)
      assert.deepEqual(retained(high, stage.width), frame)
      assert.equal(digest(resize(frame, 192).rgb), stage.inputRgb)
      assert.deepEqual(
        stage.samples.map((d) => d.seed),
        seeds,
      )
      for (const draw of stage.samples) {
        const wire = packSeed(png, draw.seed)
        assert.equal(digest(wire), draw.wire)
        assert.equal(wire.length, png.length + 4)
        assert.equal(new DataView(wire.buffer).getUint32(0), draw.seed)
        assert.ok(png.equals(wire.subarray(4)))
        const decoded = photo(draw.output).frame
        const m = measure(source, decoded)
        assert.equal(m.changed, draw.metrics.changed)
        near(m.mae, draw.metrics.mae)
        near(m.psnr ?? 0, draw.metrics.psnr)
        outputs.add(draw.output.sha256)
      }
    }
  }
  assert.equal(outputs.size, 18)
})

test('chamber rejects reordered seeds, conflicting files, unknown grids or model identities', () => {
  const invalid = (mutate: (o: typeof chamber) => void) => {
    const data = structuredClone(chamber)
    mutate(data)
    assert.throws(() => parseChamber(data, collection))
  }
  invalid((o) => o.items.reverse())
  invalid((o) => o.items[0].stages[0].samples.reverse())
  invalid((o) => {
    o.items[1].stages[0].condition.file = '../condition.png'
  })
  invalid((o) => {
    o.modelsManifestSha256 = 'f'.repeat(64)
  })
  invalid((o) => {
    o.items[0].stages[0].samples[0].seed = 124
  })
  invalid((o) => {
    o.items[0].stages[0].samples[1].output.rgbSha256 = o.items[0].source.rgbSha256
  })
  invalid((o) => {
    o.items[0].stages[0].condition.bytes = o.items[0].source.bytes
  })
  invalid((o) => {
    o.items[0].stages[0].width = 384
  })
  invalid((o) => o.items[0].stages.pop())
  assert.throws(() => resize(raster(1, 1, new Uint8Array(3)), 48))
  assert.throws(() => retained(raster(48, 36, new Uint8Array(48 * 36 * 3)), 48))
  const blank = raster(192, 144, new Uint8Array(192 * 144 * 3).fill(127))
  assert.ok(retained(blank, 48).rgb.every((v) => v === 127))
  assert.throws(() => retained(blank, 49))
})

test('target selection honors UTF-8 boundaries, BOM, newlines and surrogate rejection', () => {
  const text = '\ufeffa\n🦋ß日\u0301'
  const blob = encode(text)
  let start = 0
  for (const char of text) {
    const end = start + encode(char).length
    for (let i = start; i < end; i++) assert.deepEqual(span(blob, i), { start, end, char })
    start = end
  }
  assert.equal(boundedText('A🦋', 4), 'A')
  assert.equal(boundedText('A🦋', 5), 'A🦋')
  assert.equal(boundedText('A\ud835', 6), 'A')
  assert.equal(boundedText('\udc00b', 6), '')
  assert.throws(() => span(blob, -1))
  assert.throws(() => span(blob, blob.length))
  assert.throws(() => span(Uint8Array.of(0xff), 0))
})

test('projections and serialized traces use the exact causal window and coding distribution', () => {
  const result = follow(encode(PHRASES[3]), models.weights)
  for (const index of [0, 15, 47, 48, 52, result.data.length]) {
    const view = look(result.trace, index)
    const recorded = traceRecord(result, index, view)
    assert.equal(view.rows.length, (index % 48) + 1)
    assert.equal(view.start, index - (index % 48))
    assert.equal(recorded.rows.length, result.data.length + 1)
    assert.deepEqual(recorded.input, recorded.decoded)
    assert.equal(
      recorded.arithmeticBits + recorded.paddingBits + recorded.headerBits,
      recorded.wire.length * 8,
    )
    assert.equal(recorded.rows[index].symbol, index % 48 ? result.data[index - 1] : 256)
    for (const layer of recorded.rows[index].attention) {
      assert.equal(layer.length, 4)
      for (const head of layer) assert.equal(head.length, view.rows.length)
    }
    const sorted = ranking(result.trace[index])
    near(
      sorted.reduce((n, p) => n + p.p, 0),
      1,
    )
    assert.equal(sorted.length, 256)
    sorted.forEach(({ byte, p, numerator }, i) => {
      assert.ok(p > 0)
      if (i) assert.ok(sorted[i - 1].p >= p)
      assert.equal(numerator, recorded.rows[index].cdf[byte + 1] - recorded.rows[index].cdf[byte])
      if (byte === result.data[index]) assert.equal(p, result.packet.probabilities[index])
    })
    for (const depth of [0, 1, 2, 3]) {
      const cloud = constellation(view, depth, 3, String)
      const marked = cloud.dots.filter((d) => d.pin)
      assert.equal(marked.length, 1)
      assert.equal(marked[0].key, index)
      assert.ok(cloud.dots.every((d) => d.at.every(Number.isFinite)))
      assert.equal(
        cloud.lines.filter((s) => s.points.length === 25).length,
        depth ? view.rows.length - 1 : 0,
      )
    }
  }
})

test('positions, radii and the eight-trial download retain the same measured values', async () => {
  const study = experiment({ pattern: 'mixed', noise: 40, length: 64 }, models)
  const data = await exportStudy(study)
  assert.deepEqual(data.summary, observations(study))
  for (const [j, trial] of study.trials.entries()) {
    const row = data.trials[j]
    assert.equal(row.input.sha256, digest(trial.input))
    assert.equal(row.input.hex, Buffer.from(trial.input).toString('hex'))
    for (const record of row.packets) {
      const wire = trial.packets[record.coder].wire
      assert.equal(record.wire.sha256, digest(wire))
      assert.equal(record.wire.hex, Buffer.from(wire).toString('hex'))
      assert.equal(record.header * 8 + record.padding + record.bits, 8 * wire.length)
    }
  }
  for (const axis of ['bytes', 'mlp', 'context', 'transformer'] as const) {
    const scene = strands(study, 5, axis, 24)
    assert.equal(scene.dots.length, 8 * 64)
    const pin = scene.dots.find((d) => d.pin)
    assert.ok(pin)
    assert.equal(pin.key, 5 * 64 + 24)
    const trial = study.trials[5]
    const value =
      axis === 'bytes'
        ? trial.input[24] / 255
        : -Math.log2(trial.packets[axis].probabilities[24]) / 16
    near(Math.hypot(pin.at[1], pin.at[2]), 0.18 + 0.54 * value)
  }
})

test('the displayed frontier, plot coordinates and model charges agree for all modalities', () => {
  const data = encode('Hold a word still.')
  const packets = CODERS.map((id) => code(data, models, id))
  const text = textMatch(packets, data.length)
  assert.deepEqual(
    text.rows.map((p) => p.weights),
    [0, 0, models.mlp.length, model.length],
  )
  assert.deepEqual(
    CODERS.map((c) => cost[c]),
    text.rows.map((p) => p.weights),
  )
  for (const absolute of [true, false]) {
    const still = imageMatch(parseImages(gallery, collection), absolute)
    const sound = audioMatch(parseAudio(audio), absolute)
    for (const match of [still, sound, text])
      for (const count of [null, 1, 10, 1000, 1000000]) {
        const results = compare(match, count)
        const scene = arenaScene(results, 0)
        const points = scene.dots.filter((d) => d.key !== undefined)
        assert.equal(points.length, match.rows.length)
        for (const [i, p] of results.plotted.entries()) {
          assert.equal(p.amount, p.wire + (count ? p.weights / count : 0))
          assert.equal(
            p.efficient,
            !results.plotted.some(
              (q) =>
                q.amount <= p.amount &&
                q.error <= p.error &&
                (q.amount < p.amount || q.error < p.error),
            ),
          )
          near(p.amount, 10 ** (results.low + (results.high - results.low) * p.x), 1e-6)
          near(p.error, p.y * results.tallest)
          near(p.weights, p.z * results.biggest, 1e-7)
          assert.equal(points[i].key, i)
          assert.equal(points[i].ring, p.efficient)
        }
      }
  }
})

test('camera rotation and point selection preserve depth and unambiguous hit targets', () => {
  const turn = project({ pitch: 0, yaw: 0 })
  assert.ok(turn([0.2, 0, 1]).x > turn([0.2, 0, -1]).x)
  near(project({ pitch: 0, yaw: Math.PI / 2 })([1, 0, 0]).x, 0)
  near(ring(1, 0)[128][0], 1)
  const curve = arc([0, 0, 0], [1, 0, 0], 0.4)
  near(curve[12][1], 0.4)
  near(curve[24][0], 1)
  const hits = [
    { x: 2, y: 4, id: 7, r: 9 },
    { x: 5, y: 5, id: 2, r: 9 },
  ]
  assert.equal(pick(hits, 6, 6), 2)
  assert.equal(pick(hits, 50, 50), undefined)
})
