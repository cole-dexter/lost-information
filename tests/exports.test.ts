import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { PNG } from 'pngjs'
import { codeMessage } from '../src/codec/language.ts'
import { lossless, raster, rgba } from '../src/codec/pixels.ts'
import { predictor } from '../src/codec/predictor.ts'
import { unpack } from '../tools/unpack.ts'

const predict = predictor(readFileSync('public/collection/predictor.bin'))

test('offline packet reader reconstructs RGB and text, rejecting invalid or unbounded output', () => {
  const reference = raster(2, 1, Uint8Array.of(255, 0, 42, 3, 70, 100))
  const { wire } = lossless(reference)
  const png = PNG.sync.read(Buffer.from(unpack('packet.rgb.gz', wire)))
  assert.equal(png.width, 2)
  assert.equal(png.height, 1)
  assert.equal(png.colorType, 2)
  assert.deepEqual(png.data, Buffer.from(rgba(reference)))
  const message = codeMessage('Papillon 🦋', predict)
  assert.deepEqual(unpack('packet.mla', message.wire), message.input)
  assert.ok(Buffer.from(unpack('packet.txt.gz', message.gz)).equals(message.input))
  assert.throws(() => unpack('packet.rgb.gz', gzipSync(Uint8Array.of(0, 2, 0, 2, 1, 2, 3))))
  assert.throws(() => unpack('packet.txt.gz', gzipSync(new Uint8Array(513))))
  assert.throws(() => unpack('packet.mla', message.wire.slice(0, -1)))
  assert.throws(() => unpack('packet.mla', Uint8Array.of(77, 76, 65, 49, 0, 0, 0, 0, 128)))
  assert.throws(() => unpack('packet.mif', message.wire))
})

test('CLI uses the bundled model without network or original text and protects existing files', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'mli-'))
  t.after(() => rmSync(folder, { force: true, recursive: true }))
  const input = join(folder, 'test.mla')
  const output = join(folder, 'plain.txt')
  const message = codeMessage('A second reader.', predict)
  writeFileSync(input, message.wire)
  const command = ['--experimental-strip-types', 'tools/unpack.ts', input, output]
  const first = spawnSync(process.execPath, command)
  assert.equal(first.status, 0, first.stderr.toString())
  assert.ok(readFileSync(output).equals(message.input))
  writeFileSync(output, 'keep')
  assert.notEqual(spawnSync(process.execPath, command).status, 0)
  assert.equal(readFileSync(output, 'utf8'), 'keep')
})
