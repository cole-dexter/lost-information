import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { button } from './fixtures.ts'

type Index = { version: string; urls: string[]; integrity: Record<string, string> }
const types: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
}

// Serve successive versions from a second loopback origin. The production worker,
// CSP and museum run unchanged. Only the credits and their build digest differ.
async function editions() {
  const script = readFileSync('dist/worker.js', 'utf8')
  const line = script.indexOf('\n')
  const index: Index = JSON.parse(script.slice('const build = '.length, line))
  const csp = readFileSync('dist/_headers', 'utf8').match(/Content-Security-Policy: (.+)/)?.[1]
  if (!csp) throw new Error('No production CSP')
  const contents = new Map<string, Buffer>()
  for (const url of index.urls) {
    if (!/^\/(?:[\w-]+\/)?[\w.-]*$/.test(url) || url.includes('..'))
      throw new Error('Unknown asset')
    contents.set(url, readFileSync(url === '/' ? 'dist/index.html' : `dist${url}`))
  }
  const original = contents.get('/credits.txt')
  if (!original) throw new Error('No credits')
  const changed = Buffer.from(original)
  changed.write('TEST')
  const digest = `sha256-${createHash('sha256').update(changed).digest('base64')}`
  const never: string[] = []
  let version = 0
  const server = createServer((req, res) => {
    const path = req.url || '/'
    if (req.method !== 'GET' || (path !== '/worker.js' && !contents.has(path))) {
      never.push(`${req.method} ${path}`)
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, {
      'Cache-Control': 'no-store',
      'Content-Type':
        types[extname(path === '/' ? 'index.html' : path)] ?? 'application/octet-stream',
      'Content-Security-Policy': csp,
      'X-Content-Type-Options': 'nosniff',
    })
    if (path === '/worker.js') {
      if (!version) res.end(script)
      else {
        const update = {
          ...index,
          version: `${index.version}-${version}`,
          integrity: { ...index.integrity, '/credits.txt': digest },
        }
        res.end(`const build = ${JSON.stringify(update)}${script.slice(line)}`)
      }
    } else res.end(path === '/credits.txt' && version === 2 ? changed : contents.get(path))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const bound = server.address()
  if (!bound || typeof bound === 'string') throw new Error('No test address')
  return {
    origin: `http://127.0.0.1:${bound.port}`,
    install: (v: number) => {
      version = v
    },
    key: `lost-info-v1-${index.version}`,
    original: original.toString(),
    changed: changed.toString(),
    unexpected: never,
    close: () => {
      server.close()
      server.closeAllConnections()
    },
  }
}

async function update(page: Page) {
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    await registration.update()
    const next = registration.installing ?? registration.waiting
    if (!next) return 'no install'
    return new Promise<string>((resolve) => {
      const check = () => {
        if (
          next.state === 'installed' ||
          next.state === 'redundant' ||
          next.state === 'activated'
        ) {
          next.removeEventListener('statechange', check)
          resolve(next.state)
        }
      }
      next.addEventListener('statechange', check)
      check()
    })
  })
}

test('a mixed offline update is discarded and a complete one waits for the last old tab', async ({
  page,
  context,
}) => {
  test.slow()
  const host = await editions()
  const faults: string[] = []
  const watch = (page: Page) => {
    page.on('pageerror', (err) => faults.push(err.message))
    page.on('request', (request) => {
      if (!request.url().startsWith(`${host.origin}/`)) faults.push(request.url())
    })
    page.on('console', (msg) => {
      // The deliberately mixed version is supposed to fail a subresource integrity check.
      if (msg.type() === 'error' && !/integrity.*credits|credits.*integrity/i.test(msg.text()))
        faults.push(msg.text())
    })
  }
  const credits = (p: Page) => p.evaluate(async () => (await fetch('/credits.txt')).text())
  try {
    watch(page)
    await page.goto(`${host.origin}/#thought`)
    await expect(page.locator('.receipt')).toBeVisible()
    await button(page, 'Field notes').click()
    await button(page, 'Save offline').click()
    await expect(button(page, 'Remove offline copy')).toBeEnabled({ timeout: 85_000 })
    await expect.poll(() => page.evaluate(() => caches.keys())).toEqual([host.key])
    const second = await context.newPage()
    watch(second)
    await second.goto(`${host.origin}/#thought`)
    await expect(second.locator('.receipt')).toBeVisible()
    host.install(1)
    expect(await update(page)).toBe('redundant')
    expect(await page.evaluate(() => caches.keys())).toEqual([host.key])
    expect(await credits(second)).toBe(host.original)
    host.install(2)
    expect(await update(page)).toBe('installed')
    await page.close()
    expect(await credits(second)).toBe(host.original)
    expect(
      await second.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state),
    ).toBe('installed')
    const keys = await second.evaluate(() => caches.keys())
    expect(keys.sort()).toEqual([host.key, `${host.key}-2`])
    await second.close()
    await expect
      .poll(
        async () => {
          const observed = await Promise.all(
            context.serviceWorkers().map((w) => w.evaluate(() => caches.keys()).catch(() => [])),
          )
          return observed.some((keys) => keys.length === 1 && keys[0] === `${host.key}-2`)
        },
        { timeout: 20000 },
      )
      .toBe(true)
    const current = await context.newPage()
    watch(current)
    await context.setOffline(true)
    await current.goto(`${host.origin}/#thought`)
    await expect(current.locator('.receipt')).toBeVisible()
    expect(await credits(current)).toBe(host.changed)
    expect(await current.evaluate(() => caches.keys())).toEqual([`${host.key}-2`])
    expect(host.unexpected).toEqual([])
    expect(faults).toEqual([])
  } finally {
    host.close()
  }
})
