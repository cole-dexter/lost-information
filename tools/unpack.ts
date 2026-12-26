/** Recover raw bytes or a viewable PNG from a lossless museum download. */
import { createHash } from 'node:crypto'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { PNG } from 'pngjs'
import { compressText, expandText, MAX_MESSAGE } from '../src/codec/arithmetic.ts'
import { type Bytes, MAX_SIDE, raster, rgba } from '../src/codec/pixels.ts'
import { predictor } from '../src/codec/predictor.ts'
import { parseLanguage } from '../src/collection.ts'

function network() {
  const manifest = new URL('../public/collection/language.json', import.meta.url)
  const model = parseLanguage(JSON.parse(readFileSync(manifest, 'utf8')))
  const data = readFileSync(new URL('predictor.bin', manifest))
  if (createHash('sha256').update(data).digest('hex') !== model.sha256)
    throw new Error('Incorrect predictor')
  return predictor(data)
}

export function unpack(name: string, wire: Bytes) {
  if (name.endsWith('.mla')) {
    const predict = network()
    const bytes = expandText(wire, predict)
    const encoded = compressText(bytes, predict)
    if (!Buffer.from(encoded.wire).equals(wire)) throw new Error('Noncanonical arithmetic code')
    return bytes
  }
  if (name.endsWith('.txt.gz')) return gunzipSync(wire, { maxOutputLength: MAX_MESSAGE })
  if (name.endsWith('.rgb.gz')) {
    const data = gunzipSync(wire, { maxOutputLength: 4 + 3 * MAX_SIDE ** 2 })
    const width = data.readUInt16BE(0)
    const height = data.readUInt16BE(2)
    const source = raster(width, height, data.subarray(4))
    const png = new PNG({ width, height })
    png.data = Buffer.from(rgba(source))
    return PNG.sync.write(png, { colorType: 2 })
  }
  throw new Error('Expected a .mla, .rgb.gz or .txt.gz file')
}

if (import.meta.main) {
  const [input, output] = process.argv.slice(2)
  if (!input || !output || process.argv.length !== 4) {
    console.error('Usage: npm run unpack -- PACKET OUTPUT')
    process.exitCode = 1
  } else {
    const file = statSync(input)
    if (!file.isFile() || file.size > 2 * 1024 * 1024) throw new Error('Invalid packet size')
    const data = unpack(input, readFileSync(input))
    writeFileSync(output, data, { flag: 'wx', mode: 0o600 })
    console.log(`Wrote ${data.length} bytes to ${output}`)
  }
}
