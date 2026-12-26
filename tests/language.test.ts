import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { compressText, expandText, HEADER, MAX_MESSAGE } from '../src/codec/arithmetic.ts'
import { codeMessage, PASSAGE, predictionAt, scramble } from '../src/codec/language.ts'
import { predictor } from '../src/codec/predictor.ts'
import { parseLanguage } from '../src/collection.ts'
import { random } from '../src/scene/plate.ts'

const model = readFileSync('public/collection/predictor.bin')
const predict = predictor(model)
const decodeModel = predictor(model.slice())
const hash = (input: Uint8Array) => createHash('sha256').update(input).digest('hex')

test('pretrained neural predictor and original corpus have pinned digests', () => {
  const manifest = JSON.parse(readFileSync('public/collection/language.json', 'utf8'))
  const record = parseLanguage(manifest)
  assert.equal(hash(model), record.sha256)
  assert.equal(model.length, record.bytes)
  const corpus = gunzipSync(readFileSync('assets/training/books.txt.gz'))
  assert.equal(hash(corpus), record.corpusSha256)
  assert.equal(corpus.length, record.corpusBytes)
  assert.throws(() => predictor(model.slice(1)))
  assert.throws(() => parseLanguage({ ...manifest, format: 'wrong' }))
  assert.throws(() => parseLanguage({ ...manifest, sha256: '0'.repeat(64) }))
})
test('positive discrete distributions come only from the preceding six bytes', () => {
  const encoder = new TextEncoder()
  const a = encoder.encode('abc butterfly.')
  const b = encoder.encode('xyz butterfly!')
  const cdf = predict(a, a.length - 1)
  assert.equal(cdf.length, 257)
  assert.equal(cdf[0], 0)
  assert.ok(cdf[256] <= 32768)
  assert.ok(cdf.every((c, i) => i === 0 || c > cdf[i - 1]))
  assert.deepEqual(cdf, predict(b, b.length - 1))
  assert.notDeepEqual(cdf, predict(a, 0))
  const top = predictionAt(a, 3, predict)
  assert.ok(top[0].p >= top[1].p)
  assert.ok(top[0].p < 1)
})
test('new decoder recovers every byte value with no access to the original message', () => {
  const rng = random(39811)
  const cases = [
    Uint8Array.from({ length: 256 }, (_, i) => i),
    new Uint8Array(0),
    new Uint8Array(512).fill(117),
    ...[1, 2, 7, 9, 32, 55, 100, 255, MAX_MESSAGE].map((length) =>
      Uint8Array.from({ length }, () => Math.floor(256 * rng())),
    ),
  ]
  for (const source of cases) {
    const encoded = compressText(source, predict)
    const decoded = expandText(encoded.wire, decodeModel)
    assert.deepEqual(decoded, source)
    assert.equal(encoded.wire.length, HEADER + Math.ceil(encoded.bits / 8))
    assert.equal(encoded.probabilities.length, source.length)
    assert.equal(
      encoded.ideal,
      encoded.probabilities.reduce((sum, p) => sum - Math.log2(p), 0),
    )
    assert.ok(Math.abs(encoded.bits - encoded.ideal) < 3)
  }
})
test('controlled prose and pseudorandom messages use equal raw lengths, different wire bytes', () => {
  const plain = codeMessage(PASSAGE, predict)
  const noise = codeMessage(scramble(PASSAGE.length), predict)
  assert.equal(plain.input.length, 112)
  assert.equal(noise.input.length, plain.input.length)
  assert.equal(plain.wire.length, 45)
  assert.equal(noise.wire.length, 192)
  assert.equal(plain.gz.length, 69)
  assert.equal(noise.gz.length, 131)
  assert.ok(gunzipSync(plain.gz).equals(plain.input))
  assert.ok(plain.ideal < plain.bits)
  assert.equal(plain.bits, 291)
  assert.ok(plain.probabilities[15] > 0.8)
  assert.ok(plain.probabilities[33] < 0.005)
  assert.deepEqual(plain.wire, codeMessage(PASSAGE, predict).wire)
})
test('arbitrary UTF-8 and control bytes survive, invalid envelopes fail', () => {
  const text = '管𐐷 old · 🦋\n\u0000!'
  const { decoded, wire } = codeMessage(text, predict)
  assert.equal(new TextDecoder().decode(decoded), text)
  assert.throws(() => compressText(new Uint8Array(513), predict))
  assert.throws(() => expandText(wire.slice(1), predict))
  assert.throws(() => expandText(wire.slice(0, -1), predict))
  const huge = wire.slice()
  huge.fill(255, 4, 8)
  assert.throws(() => expandText(huge, predict))
})
