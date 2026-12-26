// Build the worker after Vite so it can cache the actual content-hashed assets.
import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'

import { join, relative as relativePath } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = new URL('../dist/', import.meta.url)
const entries = (await readdir(root, { recursive: true, withFileTypes: true })).filter((file) =>
  file.isFile(),
)
const urls = []
const digest = createHash('sha256')
const script = await readFile(new URL('./worker.js', import.meta.url), 'utf8')
digest.update(script)
for (const entry of entries) {
  const relative = relativePath(fileURLToPath(root), join(entry.parentPath, entry.name)).replaceAll(
    '\\',
    '/',
  )
  if (['worker.js', '_headers'].includes(relative)) continue
  urls.push(relative === 'index.html' ? '/' : `/${relative}`)
}
urls.sort()
let bytes = 0
for (const path of urls) {
  const data = await readFile(new URL(path === '/' ? 'index.html' : path.slice(1), root))
  bytes += data.length
  digest.update(path).update(data)
}
const version = digest.digest('hex').slice(0, 20)
const header = `const build = ${JSON.stringify({ version, urls })}\n`
await writeFile(new URL('worker.js', root), header + script)
console.log(`Offline collection ${version} · ${urls.length} files · ${bytes} bytes`)
