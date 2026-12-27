// Visit via the regular directory. No app-only test routes or preset state.
import { fileURLToPath } from 'node:url'

export function station(page) {
  const button = (name) => page.getByRole('button', { name, exact: true })
  const select = (name, value) =>
    page.getByRole('combobox', { name, exact: true }).selectOption(String(value))
  const picture = (name) => page.getByRole('img', { name, exact: true }).waitFor()
  async function visit(route) {
    await button('Exhibits').click()
    await button('Jump to rooms 06–09').click()
    await page.getByRole('dialog').locator(`[href="#${route}"]`).click()
    await page.locator('.wing h1:focus').waitFor()
  }
  return { button, select, picture, visit }
}
async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))),
    )
  })
}

export async function rooms({ browser, flat, desktop, phone, tablet, base, out, open }) {
  async function tour(engine, size, walk) {
    const page = await open(engine, size)
    const capture = async (file, element) => {
      if (element) await element.scrollIntoViewIfNeeded()
      else await page.evaluate(() => window.scrollTo(0, 0))
      await settle(page)
      // Include the page's own side margins around a detail view.
      const clip = element
        ? await element.evaluate((el) => {
            const box = el.getBoundingClientRect()
            const y = Math.max(0, Math.floor(box.top + scrollY) - 8)
            const bottom = Math.min(
              document.documentElement.scrollHeight,
              Math.ceil(box.bottom + scrollY) + 24,
            )
            return { x: 0, y, width: innerWidth, height: bottom - y }
          })
        : undefined
      await page.screenshot({
        fullPage: !!clip,
        clip,
        path: fileURLToPath(new URL(`${file}.jpg`, out)),
        type: 'jpeg',
        quality: 92,
      })
      console.log(`Captured ${file}.jpg · ${size.width} × ${size.height} viewport`)
    }
    try {
      await page.goto(base)
      await page.locator(`[data-render=${engine === flat ? 'flat' : 'webgl'}]`).waitFor()
      await walk({ page, ...station(page), capture })
    } finally {
      await page.close()
    }
  }
  await tour(browser, desktop, async ({ page, button, visit, select, picture, capture }) => {
    await button('Exhibits').click()
    await button('Jump to rooms 06–09').click()
    await capture('directory')
    await button('Close').click()
    await visit('chamber')
    await picture('Seed 83')
    await capture('chamber')
    await button('Pick 17').click()
    await picture('Nose crop, original')
    await capture('choice', page.locator('.explore').first())
    await page.locator('summary').filter({ hasText: 'one seed across' }).click()
    await button('Save width comparison').waitFor()
    await capture('widths', page.locator('.width-study'))
    await button('48 px').click()
    await select('Right', 2)
    await picture('Seed 241')
    await capture('remnant')
    await button('Blue morpho').click()
    await button('48 px').click()
    await select('Right', 2)
    await button('Reveal original').click()
    await picture('Original')
    await picture('Seed 241')
    await capture('morpho')
    await visit('arena')
    await picture('JPEG Q29')
    await page.locator('.volume').waitFor()
    await capture('arena')
    await page.locator('summary').filter({ hasText: 'Can two computers disagree?' }).click()
    await button('Find this pixel').click()
    await button('Hide RGB').waitFor()
    await capture('precision', page.locator('.arena-pair .explore'))
    await button('Include weights').click()
    await page.locator('summary').filter({ hasText: 'smaller packets' }).click()
    await capture(
      'costs',
      page.locator('section.explore').filter({ hasText: 'Every measured packet' }),
    )
    await button('Audio').click()
    await page.locator('.transport').waitFor()
    await capture('speech', page.locator('.arena-pair'))
    await visit('thought')
    await page.locator('.receipt').waitFor()
    await capture('thought')
    await button('Change an earlier byte').click()
    await button('Save both inputs & edited trace').waitFor()
    await capture('context', page.locator('.change-byte'))
    await capture(
      'interval',
      page.locator('section.explore').filter({ hasText: 'When does a bit' }),
    )
    await button('Let the model continue').click()
    await page.locator('.branch').waitFor()
    await capture('continuation', page.locator('.continuation'))
    await visit('limits')
    await page.locator('.distribution-plot').waitFor()
    await capture('limits')
    await button('Shuffle the same eight samples').click()
    await button('Save shuffled results').waitFor()
    await capture('shuffle', page.locator('section.explore').filter({ hasText: 'Same counts' }))
    await button('Run five noise levels').click()
    await button('Save all five trials').waitFor({ timeout: 45000 })
    await capture('sweep', page.locator('.noise-test'))
    await button('Noisy grammar').click()
    await select('Radius', 'transformer')
    await page.locator('.strands').waitFor()
    await capture('noise')
    await button('Seeded bytes').click()
    await button('Save generator packet').waitFor()
    await capture('generator', page.locator('.recipe'))
  })
  await tour(flat, phone, async ({ page, button, visit, capture, picture }) => {
    await visit('thought')
    await page.locator('.receipt').waitFor()
    await capture('thought-phone')
    await visit('limits')
    await page.locator('.distribution-plot').waitFor()
    await capture('limits-phone')
    await visit('chamber')
    await button('96 px').click()
    await picture('Seed 83')
    await capture('chamber-phone')
  })
  await tour(browser, tablet, async ({ page, button, visit, capture, picture }) => {
    await visit('arena')
    await button('Audio').click()
    await page.locator('.transport').waitFor()
    await capture('arena-tablet')
    await visit('chamber')
    await button('Blue morpho').click()
    await picture('Seed 83')
    await button('Wing spot').click()
    await button('Reveal original').click()
    await picture('Original')
    await capture('chamber-tablet')
  })
}

export async function measureRooms({ browser, base, open, desktop }) {
  const measurements = {}
  for (const [route, selector] of [
    ['chamber', '.chamber-pictures .photograph'],
    ['arena', '.arena-inspect .photograph'],
    ['thought', '.receipt'],
    ['limits', '.distribution-plot'],
  ]) {
    const page = await open(browser, desktop)
    try {
      // A fresh browser context per direct navigation. Count only complete
      // clears of the spatial canvas, excluding spark sprites and other artwork.
      await page.addInitScript(() => {
        const view = CanvasRenderingContext2D.prototype
        const clear = view.clearRect
        window.museumPaints = 0
        view.clearRect = function (...args) {
          if (this.canvas.classList.contains('volume')) window.museumPaints++
          return clear.apply(this, args)
        }
      })
      await page.goto(`${base}/#${route}`)
      await page.locator(selector).first().waitFor()
      await settle(page)
      const readyMs = await page.evaluate(() => Math.round(performance.now()))
      await page.waitForLoadState('networkidle')
      const startup = await page.evaluate(() => {
        const entries = ['navigation', 'resource'].flatMap((type) =>
          performance.getEntriesByType(type),
        )
        return {
          encodedBodyBytes: entries.reduce((n, r) => n + r.encodedBodySize, 0),
          transferBytes: entries.reduce((n, r) => n + r.transferSize, 0),
          requests: entries.map((r) => new URL(r.name).pathname),
        }
      })
      const score = { readyMs, selector, ...startup }
      if (route !== 'chamber') {
        await station(page).button('Enable motion').click()
        await page.waitForTimeout(500)
        const draws = await page.evaluate(async () => {
          const start = performance.now(),
            n = window.museumPaints
          await new Promise((done) => setTimeout(done, 3500))
          const elapsedMs = Math.round(performance.now() - start)
          const renders = window.museumPaints - n
          const { width, height } = document.querySelector('canvas.volume')
          return {
            elapsedMs,
            renders,
            rendersPerSecond: Math.round((10000 * renders) / elapsedMs) / 10,
            buffer: [width, height],
          }
        })
        await station(page).button('Pause motion').click()
        await settle(page)
        const paused = await page.evaluate(async () => {
          const n = window.museumPaints
          await new Promise((done) => setTimeout(done, 1000))
          return window.museumPaints - n
        })
        if (!draws.renders || paused !== 0) throw new Error(`Unexpected ${route} scheduling`)
        Object.assign(score, draws, { pausedRendersInOneSecond: paused })
      }
      measurements[route] = score
      console.log(route, score.readyMs, score.encodedBodyBytes)
    } finally {
      await page.close()
    }
  }
  return measurements
}
