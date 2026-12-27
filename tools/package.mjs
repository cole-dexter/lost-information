// Package only the deployable static files, with a fixed ZIP timestamp.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { unzipSync, zipSync } from 'fflate'

const root = new URL('../dist/', import.meta.url)
const worker = await readFile(new URL('worker.js', root), 'utf8')
const line = worker.split('\n', 1)[0]
const { urls, integrity, bytes } = JSON.parse(line.slice('const build = '.length))
const files = [
  '_headers',
  'worker.js',
  ...urls.map((url) => (url === '/' ? 'index.html' : url.slice(1))),
]
const inputs = {}
for (const name of files.sort()) {
  if (!/^(?:(?:assets|collection|chamber|mind|arena|sound)\/)?[\w-]+(?:\.[\w-]+)*$/.test(name)) {
    throw new Error(`Unexpected path in the build: ${name}`)
  }
  inputs[name] = new Uint8Array(await readFile(new URL(name, root)))
}
let cacheBytes = 0
for (const url of urls) {
  const file = inputs[url === '/' ? 'index.html' : url.slice(1)]
  cacheBytes += file.length
  const actual = `sha256-${createHash('sha256').update(file).digest('base64')}`
  if (integrity[url] !== actual) throw new Error(`Offline integrity mismatch for ${url}`)
}
if (cacheBytes !== bytes) throw new Error('Incorrect offline size')
const archive = zipSync(inputs, { level: 6, mtime: new Date(2020, 0, 1) })
const copy = unzipSync(archive)
if (
  Object.keys(copy).length !== files.length ||
  !files.every((name) => Buffer.from(inputs[name]).equals(copy[name]))
) {
  throw new Error('Static archive failed its byte comparison')
}
const folder = new URL('../artifacts/', import.meta.url)
await mkdir(folder, { recursive: true })
await writeFile(new URL('museum-static.zip', folder), archive)
console.log(`artifacts/museum-static.zip · ${files.length} files · ${archive.length} bytes`)
console.log('SHA-256', createHash('sha256').update(archive).digest('hex'))
