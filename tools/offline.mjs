// Build once Vite has produced the content-hashed modules. Keep the museum
// root-scoped and asset-only. Never package checkpoints from the inference tools.
import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative as relativePath } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = new URL('../dist/', import.meta.url)
const script = await readFile(new URL('./worker.js', import.meta.url), 'utf8')
const files = new Map()
for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue
  const relative = relativePath(fileURLToPath(root), join(entry.parentPath, entry.name)).replaceAll(
    '\\',
    '/',
  )
  if (['worker.js', '_headers'].includes(relative)) continue
  if (
    !/^(?:(?:assets|collection|chamber|mind|arena|sound)\/)?[\w-]+(?:\.[\w-]+)*$/.test(relative) ||
    /\.(?:ckpt|safetensors|pt|pth|onnx|pkl|pickle|map)$/i.test(relative)
  )
    throw new Error(`Unexpected offline asset ${relative}`)
  const data = await readFile(new URL(relative, root))
  files.set(relative === 'index.html' ? '/' : `/${relative}`, data)
}
const bytes = [...files.values()].reduce((n, data) => n + data.byteLength, 0)
// A fixed-width placeholder lets the visitor see the complete byte count before
// installation without any extra request. Require review if the collection grows.
if (bytes > 32 * 1024 * 1024) throw new Error('Review the offline size and consent copy')
const original = files.get('/').toString('utf8')
const sizeTag = /(<meta name="museum-bytes" content=")\d{10}(")/u
if (!sizeTag.test(original)) throw new Error('Missing offline size field')
const html = Buffer.from(
  original.replace(sizeTag, (_, left, right) => left + String(bytes).padStart(10, '0') + right),
)
if (html.length !== files.get('/').length) throw new Error('Offline count drift')
files.set('/', html)
await writeFile(new URL('index.html', root), html)
const urls = [...files.keys()].sort()
const integrity = Object.fromEntries(
  urls.map((path) => [
    path,
    `sha256-${createHash('sha256').update(files.get(path)).digest('base64')}`,
  ]),
)
const version = createHash('sha256')
  .update(script)
  .update(await readFile(new URL('_headers', root)))
  .update(JSON.stringify(integrity))
  .digest('hex')
  .slice(0, 20)
const header = `const build = ${JSON.stringify({ version, urls, bytes, integrity })}\n`
await writeFile(new URL('worker.js', root), header + script)
console.log(`Offline collection ${version} · ${urls.length} files · ${bytes} bytes`)
