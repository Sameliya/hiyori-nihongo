import { quietMedia } from './quiet-media.mjs'
// Production screens. No CSS overrides, no injected profile, no screenshot retouching.
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const base = process.env.HIYORI_URL || 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5198) + '/'
const phonesOnly = process.env.HIYORI_MOBILE === '1'
const dir = process.env.SCREEN_DIR || 'docs/rework/screens'
// The accessibility scan uses the same routes and content sentinels. Each hash
// gets a single entry, including the canonical chapter-one station list.
export const phoneRoutes = [
  ['starter/0', '.starter-ticket .starter-study', 'zero'],
  ['starter/1', '.starter-ticket .starter-study', 'kana-trail'],
  ['journal/61', '.station-flow[data-station="61"]', 'n2-start'],
  ['check/1', '.checkpoint .cp-slip', 'check-start'],
  ['today', '.today-sheet', 'today'],
  ['today/training', '.today-library[open] button', 'training'],
  ['finale/7', '.finale .final-view img[src]', 'hakata-last'],
  ['finale/11', '.finale .final-view img[src]', 'unzen-last'],
  ['finale/15', '.regional .region-photo[src]', 'naha-last'],
  ['finale/56', '.regional .region-photo[src]', 'kanazawa-last'],
  ['finale/100', '.regional .region-photo[src]', 'tokyo-last'],
  ['edition', '.ed-run', 'edition-home'],
  ['edition/society-01', '.ed-options', 'edition-society'],
  ['edition/science-04', '.ed-listen', 'edition-script'],
  ['edition/features', '[data-feature]', 'reading-files'],
  ['edition/file-3', '.pair-sources', 'reading-sources'],
  ['exam/weekly', '.week-piece .week-pin img[src]', 'week-album'],
  ['exam/boss7', '.weekly-cover img[src]', 'first-week'],
  ['exam/boss98', '.weekly-cover img[src]', 'last-week'],
  ['duty', '.duty-feature img[src]', 'shifts'],
  ['duty/hakata', '.duty-intro img[src]', 'duty-hakata'],
  ['duty/tokyo', '.duty-intro img[src]', 'duty-tokyo'],
  ['typecase/1', '.type-drawer', 'cabinet'],
  ['typecase/100/6', '.set-of-four', 'type-last'],
  ['office/1', '.office .delivery-preview', 'office'],
  ['departure', '.ticket-list button', 'departure'],
  ['photos', '.photo-blank img[src]', 'photos'],
  ['press/61', '.press-choices button', 'newsroom'],
  ['postmap', '.postal-map .postal-stop', 'postmap'],
  ['adventure/list/1', '.atlas-steps .station-entry', 'atlas'],
  ['adventure/1', '.platform-calls', 'platform'],
  ['adventure/2', '.umbrella-rack button', 'umbrellas'],
  ['adventure/3', '.mission-board', 'ferry'],
  ['adventure/4', '.counter-4', 'cat'],
  ['adventure/5', '.counter-5', 'change'],
  ['adventure/6', '.clock-shelf', 'morning'],
  ['adventure/7', '.meal-tray', 'order'],
  ['adventure/8', '.counter-8', 'postage'],
  ['adventure/9', '.counter-9', 'keys'],
  ['adventure/10', '.counter-10', 'footprints'],
  ['adventure/11', '.counter-11', 'tea'],
  ['adventure/37', '.trip-intro', 'books'],
  ['adventure/53', '.trip-intro', 'evening'],
  ['adventure/91', '.source-text', 'seats'],
  ['letters', '.letter-list .mail-row', 'inbox'],
  ['letters/1', '.letter-audio', 'mail'],
  ['letters/43', '.letter-audio', 'market'],
  ['letters/100', '.letter-fold .letter-art', 'welcome'],
  ['keepsakes', '.objects-book .album-spot', 'keepsakes'],
  ['recall', '.return-visit .visit-report', 'recall'],
  ['advanced', '.practice-options', 'n1-words'],
  ['trial', '.trial-shelf .trial-entry', 'trials'],
  ['trial/press', '.trial-sheet .trial-part', 'press'],
  ['trial/repair-press', '.trial-repair .trial-sheet', 'trial-repair-locked'],
  ['readiness', '.study-log .study-paper', 'readiness'],
  ['exam/N1B', '.exam-start-strip', 'n1b'],
  ['exam/N1C', '.exam-start-strip', 'n1c'],
  ['revisit/N1B/55', '.study-log h1', 'revisit-locked'],
]
assert.equal(new Set(phoneRoutes.map(([hash]) => hash)).size, phoneRoutes.length)

export async function settled(page) {
  await page.waitForFunction(() => !document.querySelector('.opening,img:not([src])'))
  await page.evaluate(async () => {
    if (document.querySelector('.load-failure,.art-unavailable'))
      throw Error('Missing content at ' + location.hash)
    await document.fonts.ready
    await Promise.all([...document.images].map((image) => image.decode()))
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
}

export async function openRoute(page, url, hash, selector) {
  const section = hash.split('/')[0] || 'journal'
  // Consecutive routes can share the same selector. Do not let the previous
  // lesson or exam satisfy a wait before React handles the hash change.
  if (new URL(page.url()).hash.slice(1).split('/')[0] === section) await page.goto('about:blank')
  await page.goto(url + (hash ? '#' + hash : ''))
  const view = page.locator('.main-wrap[data-page="' + section + '"]')
  await view.locator(selector).first().waitFor()
  await settled(page)
}

const errors = [],
  measurements = []
const record = (browser, release) =>
  writeFileSync(
    join(dir, 'screens.json'),
    JSON.stringify({ release, browser: browser.version(), site: base, errors, measurements }, null, 2) +
      '\n',
  )
async function scan(browser, release, width, height) {
  const mobile = width < 600
  const ctx = await browser.newContext({
    viewport: { width, height },
    locale: 'zh-CN',
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: 1,
  })
  await quietMedia(ctx)
  const p = await ctx.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push([width, 'exception', e.message]))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push([width, 'console', m.text().slice(0, 180)])
  })
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push([width, r.status(), r.url()])
  })
  await p.addInitScript(() => {
    window.rejections = []
    window.addEventListener('unhandledrejection', (event) => window.rejections.push(String(event.reason)))
  })
  const ready = () => settled(p)
  async function position(selector, top = mobile ? 68 : 84) {
    await p
      .locator(selector)
      .first()
      .evaluate(
        (el, t) => window.scrollBy({ top: el.getBoundingClientRect().top - t, behavior: 'instant' }),
        top,
      )
    await ready()
  }
  async function snap(name) {
    await ready()
    const file = name + '-' + width + (phonesOnly ? '.jpg' : '.png')
    assert.ok(!measurements.some((r) => r.file === file), 'Duplicate screenshot: ' + file)
    const observed = await p.evaluate(() => {
      const body = document.documentElement
      const header = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0
      const bottom = document.querySelector('.main-nav')?.getBoundingClientRect()
      const edge = bottom && bottom.top > innerHeight * 0.5 ? bottom.top : innerHeight
      const hero = document.querySelector('dialog[open]') || document.querySelector('.main-wrap')
      const xOver = [...hero.querySelectorAll('input:not([type=range]),button,textarea,select,canvas')]
        .filter((n) => {
          const b = n.getBoundingClientRect()
          const chapters = n.closest('.atlas-chapters')
          if (
            chapters &&
            getComputedStyle(chapters).overflowX === 'auto' &&
            b.width <= chapters.clientWidth
          )
            return false
          return (
            b.width > 0 &&
            b.top < innerHeight &&
            b.bottom > 0 &&
            (b.left < -1 || b.right > innerWidth + 1) &&
            !n.closest('.canvas-world')
          )
        })
        .map((x) => x.getAttribute('aria-label') || x.innerText?.slice(0, 40))
      const data = {
        title: document.title,
        hash: location.hash,
        docWidth: body.scrollWidth,
        innerWidth,
        header,
        edge,
        scrollY,
        screenOverflow: xOver,
        unhandled: window.rejections,
      }
      if (hero.querySelector('.dictionary')) {
        const search = hero.querySelector('.searchbox')
        const usable =
          search.querySelector('input').getBoundingClientRect().left -
          search.querySelector('svg').getBoundingClientRect().right
        data.searchGap = usable
        data.contextExpanded = !!hero.querySelector('details.source-excerpt')?.open
        data.word = hero.querySelector('.word-card strong').innerText
        data.actions = [...hero.querySelectorAll('.word-card .word-actions button')]
          .slice(0, 2)
          .map((n) => [n.offsetWidth, n.offsetHeight])
        data.exampleBottom = hero.querySelector('.word-card .example').getBoundingClientRect().bottom
      }
      if (nameOrFalse()) {
        const r = document.querySelector('.reading')
        data.paragraphs = 1 + r.querySelectorAll('.paragraph-break').length
        data.ruby = Object.fromEntries(
          ['録音', '十一', '秒', '一瞬'].map((word) => {
            const node = r.querySelector('[data-word="' + word + '"]')
            if (!node?.querySelector('rt')) return [word, null]
            const rt = getComputedStyle(node.querySelector('rt')),
              ruby = getComputedStyle(node.querySelector('ruby'))
            const base = node.querySelector('.ruby-base')
            const range = new Range()
            range.selectNodeContents(base)
            return [
              word,
              {
                ratio: Math.round((parseFloat(rt.fontSize) / parseFloat(ruby.fontSize)) * 1000) / 1000,
                alignment: ruby.rubyAlign,
                advanceEm:
                  Math.round((100 * range.getBoundingClientRect().width) / parseFloat(ruby.fontSize)) /
                  100,
              },
            ]
          }),
        )
      }
      function nameOrFalse() {
        return location.hash.includes('lesson/95/3') && !!document.querySelector('.reading')
      }
      return data
    })
    measurements.push({ file, width, height, ...observed })
    if (
      observed.docWidth > observed.innerWidth ||
      observed.screenOverflow.length ||
      observed.unhandled.length
    )
      errors.push([file, observed.screenOverflow, observed.unhandled])
    if (
      name === 'dictionary' &&
      (observed.searchGap < 6 ||
        observed.contextExpanded ||
        observed.word !== '録音' ||
        JSON.stringify(observed.actions[0]) !== JSON.stringify(observed.actions[1]) ||
        observed.exampleBottom > height)
    )
      errors.push([file, 'entry geometry'])
    await p.screenshot({
      path: join(dir, file),
      animations: 'disabled',
      ...(phonesOnly ? { type: 'jpeg', quality: 72 } : {}),
    })
  }
  const press = (locator) => (mobile ? locator.tap() : locator.click())
  const click = (label) => press(p.getByRole('button', { name: label, exact: true }).first())
  const route = (hash, selector) => openRoute(p, base, hash, selector)
  await route('', '.journal-photo img[src]')
  await snap('journal')
  if (mobile) {
    for (const [where, selector, file] of phoneRoutes) {
      await route(where, selector)
      await snap(file)
    }
  }
  await route('map', '.start-lesson')
  await p.locator('.pin-shiba[src]').waitFor()
  await p.locator('.landscape[src]').waitFor()
  await p.waitForLoadState('networkidle')
  await snap('home')
  if (mobile) {
    await position('.ticket', width === 320 ? 89 : 123)
    await snap('ticket')
  } else {
    const ticket = await p.locator('.ticket').boundingBox()
    assert(ticket.x > 600 && ticket.y + ticket.height <= height)
  }
  await click('下一段路线')
  await p.locator('.ticket-ordinal').filter({ hasText: '第 08 站' }).waitFor()
  await p.locator('.pin-shiba[src]').waitFor()
  await position('.map-paper', width === 320 ? 62 : 85)
  await snap('route-08')
  await route('lesson/1/0', '.grammar-block')
  await snap('lesson-01')
  await route('lesson/95/3', '.reading .japanese')
  await position('.unit article:has(.reading)')
  await snap('reading-95')
  await press(p.locator('.reading [data-word="録音"]').first())
  await p.locator('.word-card .example').first().waitFor()
  await p.getByLabel('查词内容').focus()
  await p.waitForLoadState('networkidle')
  await p.waitForFunction(() => document.querySelector('.dictionary .example rt') !== null)
  await snap('dictionary')
  await click('关闭')
  await position('.breakdown')
  await snap('syntax-95')
  await press(p.locator('.parse-row').nth(6).locator('button'))
  await position('.parse-row:nth-child(6)')
  await snap('syntax-inner')
  await route('kana', '.kana-work')
  await click('片假名')
  await click('特殊拍')
  await press(p.locator('.kana-rows').getByText('ッ', { exact: true }))
  if (mobile) await position('.kana-work', 57)
  await snap('kana-tsu')
  if (width === 320) {
    await position('.kana-how', 68)
    await snap('tsu-example')
  }
  await click('平假名')
  await click('清音与拨音')
  await press(p.locator('.kana-rows').getByText('あ', { exact: true }))
  await click('手写')
  await p.locator('.ink [data-stroke="1"]').waitFor()
  await p.locator('.ink canvas').scrollIntoViewIfNeeded()
  await ready()
  const track = await p.locator('.ink [data-stroke="1"]').evaluate((path) =>
    Array.from({ length: 32 }, (_, i) => {
      const v = path
        .getPointAtLength((i / 31) * path.getTotalLength())
        .matrixTransform(path.getScreenCTM())
      return [v.x, v.y]
    }),
  )
  if (mobile) {
    const devtools = await ctx.newCDPSession(p)
    for (const [i, [x, y]] of track.entries()) {
      await devtools.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [{ x, y }],
      })
    }
    await devtools.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await devtools.detach()
  } else {
    await p.mouse.move(...track[0])
    await p.mouse.down()
    for (const point of track.slice(1)) await p.mouse.move(...point)
    await p.mouse.up()
  }
  await p.locator('.ink-progress').filter({ hasText: '第 2/3 笔' }).waitFor()
  await snap('handwriting')
  await click('盲写')
  await snap('freehand')
  await route('sound-laws', '.sound-card')
  if (mobile) await position('.training-top', 89)
  await snap('sound-laws')
  await route('contrast', '.compare-card')
  if (mobile) await position('.training-top', 80)
  await snap('contrast')
  await p.getByLabel('查找词语').fill('大丈夫')
  await click('开始练习')
  await p.locator('.workshop-test').waitFor()
  await snap('contrast-quiz')
  await route('exam/N1', '.exam-block')
  await snap('n1')
  await click('更多')
  await p.locator('.tool-groups').waitFor()
  await snap('toolbox')
  await press(p.getByRole('button', { name: /设置与 AI/ }).last())
  await p.locator('dialog .settings').waitFor()
  await snap('connection')
  await click('关闭')
  if (await p.locator('dialog[open]').count()) await click('关闭')
  await route('lesson/95/4', '.writing-tabs')
  await press(p.locator('.writing-tabs button').last())
  await p.locator('.jp-input textarea').fill('すべての記録を残さないまでも、音の有無は確かめたいです。')
  await click('提交作文')
  await p.locator('.form-feedback').waitFor()
  await position('.correction')
  await snap('writing-advice')
  await ctx.close()
  record(browser, release)
  console.log(
    'inspected',
    width,
    'CSS px,',
    measurements.filter((x) => x.width === width).length,
    'screens',
  )
}
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  mkdirSync(dir, { recursive: true })
  const release = readFileSync('dist/sw.js', 'utf8').match(/version="(hiyori-[a-f0-9]+)"/)[1]
  const browser = await chromium.launch()
  try {
    for (const [w, h] of [...(phonesOnly ? [] : [[1440, 900]]), [390, 844], [320, 568]])
      await scan(browser, release, w, h)
    assert.deepEqual(errors, [])
  } finally {
    record(browser, release)
    await browser.close()
  }
}
