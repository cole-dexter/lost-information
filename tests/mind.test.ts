import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import summary from '../public/mind/transformer.json' with { type: 'json' }
import { expandText } from '../src/codec/arithmetic.ts'
import { boundedText, code, distribution, follow, PHRASES } from '../src/mind/coding.ts'
import { continuation, STEPS } from '../src/mind/continue.ts'
import { CORPUS_HASH, MLP_HASH, PARAMS, TRANSFORMER_HASH } from '../src/mind/identity.ts'
import { editByte, intervention } from '../src/mind/intervene.ts'
import {
  empirical,
  experiment,
  fixture,
  LENGTHS,
  noiseSeries,
  orderFor,
  permute,
  SEEDS,
  samples,
  stats,
} from '../src/mind/limits.ts'
import { projectStates } from '../src/mind/projection.ts'
import { describeFixture, expandRecipe } from '../src/mind/recipe.ts'
import {
  attentionRow,
  probability,
  readTransformer,
  type Trace,
  transformer,
} from '../src/mind/transformer.ts'
import { unpack } from '../tools/unpack.ts'
import examples from './fixtures/mind.json' with { type: 'json' }

const blob = readFileSync('public/mind/transformer.bin')
const weights = readTransformer(blob)
const models = { weights, mlp: readFileSync('public/collection/predictor.bin') }
const digest = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const corpus = gunzipSync(readFileSync('assets/training/books.txt.gz'))

test('prefix-only generation feeds back real predictions, respects resets and can disagree', () => {
  const prefix = Buffer.from(PHRASES[0]).subarray(0, 25)
  const choices = continuation(prefix, weights)
  assert.equal(choices.length, STEPS)
  assert.equal(String.fromCharCode(...choices.map((c) => c.byte)), 'a little the')
  assert.deepEqual(choices[0], { byte: 97, count: 3857, total: 32735 })
  assert.notEqual(choices[0].byte, Buffer.from(PHRASES[0])[25])
  assert.deepEqual(
    continuation(Buffer.alloc(48, 101), weights),
    continuation(new Uint8Array(), weights),
  )
  assert.throws(() => continuation(Buffer.alloc(96), weights))
  for (const n of [0, 15, 46, 48, 94, 95]) {
    const start = Buffer.alloc(n, 65)
    const output = continuation(start, weights)
    const data = Buffer.from([...start, ...output.map((row) => row.byte)])
    const reference = follow(data, weights)
    for (const [i, choice] of output.entries()) {
      const { cdf } = reference.trace[n + i]
      const mass = Array.from({ length: 256 }, (_, b) => cdf[b + 1] - cdf[b])
      assert.equal(choice.byte, mass.indexOf(Math.max(...mass)))
      assert.equal(choice.count, mass[choice.byte])
      assert.equal(choice.total, cdf[256])
    }
  }
})

test('a known-seed description is exact only for its own fixtures', () => {
  for (const length of LENGTHS)
    for (const seed of SEEDS) {
      const sample = fixture({ pattern: 'uniform', length, noise: 0 }, seed)
      const wire = describeFixture(sample)
      assert.equal(wire.length, 10)
      assert.equal(Buffer.from(wire).readUInt32BE(6), seed)
      assert.deepEqual(unpack('fixture.mxs', wire), sample.input)
      assert.deepEqual(expandRecipe(Buffer.concat([Buffer.of(2), wire]).subarray(1)), sample.input)
      assert.throws(() => describeFixture({ ...sample, seed: null }))
      assert.throws(() => describeFixture({ ...sample, seed: seed + 1 }))
      assert.throws(() => describeFixture(fixture({ pattern: 'mixed', length, noise: 50 }, seed)))
    }
  const vector = Buffer.from('4d58533100c000000029', 'hex')
  assert.equal(
    digest(expandRecipe(vector)),
    '28ab0394b378d46760b60f46c12496fd5aa98924c6a80c93a74bc2a4d68cbed9',
  )
  for (const bad of [
    vector.subarray(0, 9),
    Buffer.alloc(10),
    Buffer.from(vector).fill(0, 4, 6),
    Buffer.from(vector).fill(0, 6),
  ]) {
    assert.throws(() => expandRecipe(bad))
  }
})
function traceHash(rows: Trace[]) {
  const hash = createHash('sha256')
  for (const r of rows) {
    function add(v: Int32Array | Uint32Array) {
      const data = Buffer.alloc(v.length * 4)
      for (let i = 0; i < v.length; i++) data.writeInt32LE(v[i], i * 4)
      hash.update(data)
    }
    add(r.states[0])
    r.attention.forEach((a, i) => {
      add(a)
      add(r.states[i + 1])
    })
    add(r.logits)
    add(r.cdf)
  }
  return hash.digest('hex')
}

test('open transformer, corpus identity, malformed headers and all held-out phrases', () => {
  assert.equal(digest(blob), summary.sha256)
  assert.equal(digest(blob), TRANSFORMER_HASH)
  assert.equal(digest(models.mlp), MLP_HASH)
  assert.equal(summary.parameters, PARAMS)
  assert.equal(summary.corpusSha256, CORPUS_HASH)
  assert.equal(summary.bytes, blob.length)
  assert.equal(digest(corpus), summary.corpusSha256)
  assert.equal(summary.parameters, 32 * (257 + 48) + 3 * (4 * 32 * 32 + 2 * 32 * 64) + 256 * 32)
  for (const [i, phrase] of PHRASES.entries()) {
    assert.equal(corpus.includes(phrase), false)
    assert.equal(Buffer.from(phrase).toString('hex'), examples[i].inputHex)
  }
  assert.throws(() => readTransformer(blob.subarray(1)))
  const broken = Buffer.from(blob)
  broken[5] = 0
  assert.throws(() => readTransformer(broken))
  const early = transformer(weights)
  assert.throws(() => early(new Uint8Array(3), 1))
  assert.equal(boundedText('a🦋z', 4), 'a')
  assert.equal(boundedText('a🦋z', 5), 'a🦋')
})

test('every inclusive interval uses exactly the observed integer mass and contiguous bit offsets', () => {
  for (const phrase of [...PHRASES, 'a', '🦋'.repeat(22)]) {
    const { trace, intervals, data, packet } = follow(Buffer.from(phrase), weights)
    assert.equal(intervals.length, data.length)
    let [lo, hi, written, pending] = [0, 2 ** 32 - 1, 0, 0]
    for (const [i, range] of intervals.entries()) {
      const { cdf } = trace[i]
      assert.equal(range.low, lo)
      assert.equal(range.high, hi)
      // Independent integer arithmetic, including the full 2^32 initial range.
      const boundary = (b: number) =>
        lo + Number((BigInt(hi - lo + 1) * BigInt(cdf[b])) / BigInt(cdf[256]))
      assert.equal(range.narrowLow, boundary(data[i]))
      assert.equal(range.narrowHigh, boundary(data[i] + 1) - 1)
      assert.ok(range.narrowLow <= range.narrowHigh)
      assert.ok(range.nextLow < 2 ** 31 && range.nextHigh >= 2 ** 31)
      assert.ok(range.nextLow < 2 ** 30 || range.nextHigh >= 3 * 2 ** 30)
      const shifts = range.written - written + range.deferred - pending
      assert.equal(
        range.nextHigh - range.nextLow + 1,
        (range.narrowHigh - range.narrowLow + 1) * 2 ** shifts,
      )
      assert.ok(range.written >= written && range.written <= packet.bits)
      lo = range.nextLow
      hi = range.nextHigh
      written = range.written
      pending = range.deferred
    }
    assert.equal(packet.bits - written, pending + 2)
    const bits = Array.from(packet.wire.slice(8), (b) => b.toString(2).padStart(8, '0')).join('')
    const finish = lo < 2 ** 30 ? '0' : '1'
    assert.equal(
      bits.slice(written, packet.bits),
      finish + (finish === '0' ? '1' : '0').repeat(pending + 1),
    )
    assert.ok(/^0*$/.test(bits.slice(packet.bits)))
  }
})

test('paired shuffles preserve every histogram, including locally drawn samples', () => {
  for (const length of LENGTHS) {
    const order = orderFor(length)
    assert.deepEqual(orderFor(length), order)
    const canonical = Array.from({ length }, (_, i) => i)
    assert.notDeepEqual(order, canonical)
    assert.deepEqual(
      [...order].sort((a, b) => a - b),
      canonical,
    )
  }
  for (const pattern of ['grammar', 'fresh'] as const) {
    const plan = { pattern, length: 64, noise: 50 } as const
    const rows = samples(plan)
    const snapshots = rows.map((row) => Buffer.from(row.input))
    assert.throws(() => permute({ plan, rows: rows.slice(1) }, models), /paired input/)
    const { trials, order } = permute({ plan, rows }, models)
    assert.ok(order)
    for (const [i, t] of trials.entries()) {
      assert.equal(t.seed, rows[i].seed)
      assert.deepEqual(snapshots[i], Buffer.from(rows[i].input))
      assert.deepEqual(Buffer.from(t.input), Buffer.from(order.map((j) => snapshots[i][j])))
      assert.deepEqual(t.input.slice().sort(), rows[i].input.slice().sort())
      assert.equal(t.entropy, empirical(rows[i].input))
    }
  }
})

test('TypeScript matches independent Python hidden states, attention, logits, integer frequencies and lossless packets', () => {
  for (const item of examples) {
    const data = Buffer.from(item.inputHex, 'hex')
    const result = follow(data, weights)
    assert.equal(result.trace.length, data.length + 1)
    assert.equal(traceHash(result.trace), item.traceSha256, item.name)
    for (const name of ['mlp', 'transformer', 'context'] as const) {
      const oracle = item.entries[name]
      const report = code(data, models, name)
      assert.equal(report.bits, oracle.bits)
      assert.ok(Math.abs((report.ideal ?? 0) - oracle.ideal) < 1e-8)
      assert.equal(digest(report.wire), oracle.sha256)
      assert.equal(report.wire.length * 8, report.bits + report.padding + 64)
      const original = expandText(Buffer.from(oracle.hex, 'hex'), distribution(models, name), name)
      assert.deepEqual(Buffer.from(original), data)
    }
    assert.throws(() => expandText(result.packet.wire, transformer(weights), 'context'))
  }
})

test('each trace is causal, masks future keys and uses a fresh context at position 48', () => {
  const a = follow(Buffer.alloc(99, 61), weights),
    b = follow(Buffer.alloc(99, 110), weights)
  for (const index of [0, 48, 96]) {
    assert.deepEqual(a.trace[index], b.trace[index])
    assert.equal(a.trace[index].symbol, 256)
    assert.notDeepEqual(a.trace[index + 1].cdf, b.trace[index + 1].cdf)
  }
  for (const row of a.trace) {
    assert.ok(row.cdf[256] <= 32768)
    for (let i = 0; i < 256; i++) assert.ok(probability(row.cdf, i) > 0)
    for (let block = 0; block < 3; block++)
      for (let h = 0; h < 4; h++) {
        const attn = attentionRow(row, block, h)
        assert.equal(attn.length, row.position + 1)
        assert.ok(Math.abs(attn.reduce((x, y) => x + y) - 1) < 1e-10)
      }
  }
  const held = Buffer.from(PHRASES[0])
  const altered = Buffer.from(PHRASES[1])
  assert.deepEqual(
    follow(held, weights).trace.slice(0, 26),
    follow(altered, weights).trace.slice(0, 26),
  )
})

test('one-byte edits preserve boundaries, affect the next distribution and disappear on reset', () => {
  const original = Buffer.from(PHRASES[0])
  const first = follow(original, weights)
  const edit = editByte(original, 24, 113)
  const second = follow(edit, weights)
  assert.equal(original.toString(), PHRASES[0])
  const observed = intervention(first, second, 25, 24, 2, 0)
  assert.equal(observed.visible, true)
  assert.ok(observed.distance > 0 && observed.distance < 1)
  assert.ok(
    Math.abs(observed.deltaBits - (-Math.log2(observed.after) + Math.log2(observed.before))) <
      1e-12,
  )
  assert.equal(observed.attentionBefore, attentionRow(first.trace[25], 1, 0)[25])
  assert.equal(observed.attentionAfter, attentionRow(second.trace[25], 1, 0)[25])
  assert.deepEqual(first.trace.slice(0, 25), second.trace.slice(0, 25))
  assert.throws(() => editByte(Buffer.from('🦋'), 1, 65))
  assert.throws(() => editByte(original, 24, 32))
  assert.throws(() => intervention(first, second, 24, 24, 0, 0))
  const reset = follow(Buffer.from(PHRASES[3]), weights)
  const prior = follow(editByte(reset.data, 47, 46), weights)
  const unchanged = intervention(reset, prior, 48, 47, 1, 0)
  assert.equal(unchanged.visible, false)
  assert.equal(unchanged.attentionBefore, null)
  assert.equal(unchanged.distance, 0)
  assert.deepEqual(reset.trace.slice(48), prior.trace.slice(48))
  assert.notDeepEqual(reset.packet.wire, prior.packet.wire)
})

test('PCA axes are orthonormal, centered and explain the stated share of variance', () => {
  const { trace } = follow(Buffer.from(PHRASES[0]), weights)
  const { positions, variance, basis, mean } = projectStates(trace)
  const points = positions.flat()
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++)
      assert.ok(
        Math.abs(basis[i].reduce((sum, x, k) => sum + x * basis[j][k], 0) - Number(i === j)) < 1e-9,
      )
    assert.ok(Math.abs(points.reduce((s, p) => s + p[j], 0)) < 1e-8)
    const fraction =
      points.reduce((s, p) => s + p[j] ** 2, 0) /
      (points.length * (1 - mean.reduce((s, x) => s + x * x, 0)))
    assert.ok(Math.abs(fraction - variance[j]) < 1e-8)
  }
  assert.ok(variance[0] >= variance[1] && variance[1] >= variance[2] && variance[2] > 0)
  assert.ok(variance.reduce((s, x) => s + x, 0) <= 1.0000001)
})

test('fixed trials are reproducible, nested corruption and secure samples have separate origins', () => {
  const plan = { pattern: 'mixed', length: 64, noise: 25 } as const
  assert.deepEqual(samples(plan), samples(plan))
  assert.deepEqual(samples({ ...plan, noise: 0 }), samples({ ...plan, pattern: 'grammar' }))
  for (const seed of SEEDS) {
    const first = fixture(plan, seed)
    const last = fixture({ ...plan, noise: 100 }, seed)
    const clean = fixture({ ...plan, noise: 0 }, seed)
    assert.ok(first.replaced > 0 && first.replaced < last.replaced)
    for (let i = 0; i < 64; i++)
      assert.ok(first.input[i] === last.input[i] || first.input[i] === clean.input[i])
  }
  assert.throws(() => fixture({ ...plan, pattern: 'fresh' }, 41))
  assert.throws(() => fixture(plan, 0))
  assert.throws(() => fixture({ ...plan, noise: 101 }, 1))
  const secure = samples({ ...plan, pattern: 'fresh' })
  assert.equal(secure.length, 8)
  assert.ok(secure.every((s) => s.seed === null && s.input.length === 64))
  assert.equal(new Set(secure.map((s) => digest(s.input))).size, 8)
  assert.throws(() => samples({ ...plan, pattern: 'fresh' }, {} as Crypto))
  assert.deepEqual(stats([1, 2, 3]), { mean: 2, sd: 1, min: 1, max: 3 })
  assert.equal(empirical(Uint8Array.from([0, 1, 2, 3])), 2)
  assert.equal(empirical(new Uint8Array(64)), 0)
})

test('lossless trials actually decode in every condition and count all overhead', () => {
  for (const pattern of ['pulse', 'grammar', 'mixed', 'uniform', 'fresh'] as const) {
    const result = experiment({ pattern, length: 64, noise: 50 }, models)
    assert.equal(result.trials.length, 8)
    for (const trial of result.trials) {
      for (const packet of Object.values(trial.packets)) {
        const { coder, wire } = packet
        assert.equal(packet.bits + packet.header * 8 + packet.padding, wire.length * 8)
        const decoded =
          coder === 'gzip' ? gunzipSync(wire) : expandText(wire, distribution(models, coder), coder)
        assert.deepEqual(Buffer.from(decoded), Buffer.from(trial.input))
      }
    }
  }
})

test('the five-level experiment keeps all earlier replacements and reports complete progress', () => {
  const steps: number[] = []
  const runs = noiseSeries(64, models, (n) => steps.push(n))
  assert.deepEqual(
    steps,
    Array.from({ length: 40 }, (_, i) => i + 1),
  )
  assert.deepEqual(
    runs.map((r) => r.plan.noise),
    [0, 25, 50, 75, 100],
  )
  for (const [i, seed] of SEEDS.entries()) {
    let prior = 0
    const bare = runs[0].trials[i]
    for (const run of runs) {
      const sample = run.trials[i]
      assert.equal(sample.seed, seed)
      assert.ok(sample.replaced >= prior)
      prior = sample.replaced
      for (let j = 0; j < 64; j++)
        if (sample.input[j] !== bare.input[j])
          assert.equal(sample.input[j], runs[4].trials[i].input[j])
    }
    assert.equal(prior, 64)
  }
})

test('all byte coders export independently decodable downloads and reject invalid envelopes', () => {
  const data = Uint8Array.from({ length: 512 }, (_, i) => i % 256)
  for (const [coder, ext] of [
    ['gzip', 'txt.gz'],
    ['context', 'mkt'],
    ['mlp', 'mla'],
    ['transformer', 'mtr'],
  ] as const) {
    const packet = code(data, models, coder)
    const filename = `example.${ext}`
    assert.deepEqual(Buffer.from(unpack(filename, packet.wire)), Buffer.from(data))
    assert.throws(() => unpack(filename, packet.wire.subarray(0, packet.wire.length - 4)))
    const corrupt = packet.wire.slice()
    corrupt[0] ^= 1
    assert.throws(() => unpack(filename, corrupt))
    if (coder !== 'gzip') {
      assert.throws(() => unpack(filename, Uint8Array.from([...packet.wire, 0])))
      const invalid = packet.wire.slice()
      new DataView(invalid.buffer).setUint32(4, 513)
      assert.throws(() => unpack(filename, invalid))
    }
  }
})
