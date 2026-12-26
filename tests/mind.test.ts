import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import summary from '../public/mind/transformer.json' with { type: 'json' }
import { expandText } from '../src/codec/arithmetic.ts'
import { boundedText, code, distribution, follow, PHRASES } from '../src/mind/coding.ts'
import { empirical, experiment, fixture, SEEDS, samples, stats } from '../src/mind/limits.ts'
import { projectStates } from '../src/mind/projection.ts'
import {
  attentionRow,
  probability,
  readTransformer,
  type Trace,
  transformer,
} from '../src/mind/transformer.ts'
import examples from './fixtures/mind.json' with { type: 'json' }

const blob = readFileSync('public/mind/transformer.bin')
const weights = readTransformer(blob)
const models = { weights, mlp: readFileSync('public/collection/predictor.bin') }
const digest = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const corpus = gunzipSync(readFileSync('assets/training/books.txt.gz'))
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
