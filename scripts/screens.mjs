// Production screens. No CSS overrides, no injected profile, no screenshot retouching.
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
const base = process.env.HIYORI_URL || 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5198) + '/'
const dir = process.env.SCREEN_DIR || 'docs/rework/screens'
mkdirSync(dir, { recursive: true })
const release = readFileSync('dist/sw.js', 'utf8').match(/version="(hiyori-[a-f0-9]+)"/)[1]
const browser = await chromium.launch()
const errors = [],
  measurements = []
const record = () =>
  writeFileSync(
    join(dir, 'screens.json'),
    JSON.stringify({ release, browser: browser.version(), site: base, errors, measurements }, null, 2) +
      '\n',
  )
async function scan(width, height) {
  const mobile = width < 600
  const ctx = await browser.newContext({
    viewport: { width, height },
    locale: 'zh-CN',
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: 1,
  })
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
  async function ready() {
    await p.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].filter((i) => i.src).map((i) => i.decode()))
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
  }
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
    const file = name + '-' + width + '.png'
    const observed = await p.evaluate(() => {
      const body = document.documentElement
      const header = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0
      const bottom = document.querySelector('.main-nav')?.getBoundingClientRect()
      const edge = bottom && bottom.top > innerHeight * 0.5 ? bottom.top : innerHeight
      const hero = document.querySelector('dialog[open]') || document.querySelector('.main-wrap')
      const xOver = [...hero.querySelectorAll('input:not([type=range]),button,textarea,select,canvas')]
        .filter((n) => {
          const b = n.getBoundingClientRect()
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
    await p.screenshot({ path: join(dir, file), animations: 'disabled' })
  }
  const click = (label) => p.getByRole('button', { name: label, exact: true }).first().click()
  async function route(route, sel) {
    await p.goto(base + '#' + route)
    await p.locator(sel).first().waitFor()
    await ready()
  }
  await p.goto(base)
  await p.locator('.start-lesson').waitFor()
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
  await p.locator('.ticket-ordinal').filter({ hasText: '第 08 课' }).waitFor()
  await p.locator('.pin-shiba[src]').waitFor()
  await position('.map-paper', width === 320 ? 62 : 85)
  await snap('route-08')
  await route('lesson/1/0', '.grammar-block')
  await snap('lesson-01')
  await route('lesson/95/3', '.reading .japanese')
  await position('.unit article:has(.reading)')
  await snap('reading-95')
  await p.locator('.reading [data-word="録音"]').first().click()
  await p.locator('.word-card .example').first().waitFor()
  await p.getByLabel('查词内容').focus()
  await p.waitForLoadState('networkidle')
  await p.waitForFunction(() => document.querySelector('.dictionary .example rt') !== null)
  await snap('dictionary')
  await click('关闭')
  await position('.breakdown')
  await snap('syntax-95')
  await p.locator('.parse-row').nth(6).locator('button').click()
  await position('.parse-row:nth-child(6)')
  await snap('syntax-inner')
  await route('kana', '.kana-work')
  await click('片假名')
  await click('特殊拍')
  await click('ッ')
  if (mobile) await position('.kana-work', 57)
  await snap('kana-tsu')
  if (width === 320) {
    await position('.kana-how', 68)
    await snap('tsu-example')
  }
  await click('平假名')
  await click('清音与拨音')
  await p.locator('.kana-rows button[aria-label="あ"]').click()
  await click('手写')
  await p.locator('.ink [data-stroke="1"]').waitFor()
  await ready()
  const track = await p.locator('.ink [data-stroke="1"]').evaluate((path) =>
    Array.from({ length: 32 }, (_, i) => {
      const v = path
        .getPointAtLength((i / 31) * path.getTotalLength())
        .matrixTransform(path.getScreenCTM())
      return [v.x, v.y]
    }),
  )
  await p.mouse.move(...track[0])
  await p.mouse.down()
  for (const point of track.slice(1)) await p.mouse.move(...point)
  await p.mouse.up()
  await p.locator('.ink-progress').filter({ hasText: '第 2 / 3 笔' }).waitFor()
  await snap('handwriting')
  await click('盲写')
  await snap('freehand')
  await route('sound-laws', '.sound-card')
  if (mobile) await position('.training-top', 89)
  await snap('sound-laws')
  await route('contrast', '.compare-card')
  if (mobile) await position('.training-top', 80)
  await snap('contrast')
  await p.getByLabel('查找训练词').fill('大丈夫')
  await click('专项快测')
  await p.locator('.workshop-test').waitFor()
  await snap('contrast-quiz')
  await route('exam/N1', '.exam-block')
  await snap('n1')
  await click('工具')
  await p.locator('.tool-list').waitFor()
  await snap('toolbox')
  await p
    .getByRole('button', { name: /设置与 AI/ })
    .last()
    .click()
  await p.locator('dialog .settings').waitFor()
  await snap('connection')
  await click('关闭')
  if (await p.locator('dialog[open]').count()) await click('关闭')
  await route('lesson/95/4', '.writing-tabs')
  await p.locator('.writing-tabs button').last().click()
  await p.locator('.jp-input textarea').fill('すべての記録を残さないまでも、音の有無は確かめたいです。')
  await click('提交作文')
  await p.locator('.form-feedback').waitFor()
  await position('.correction')
  await snap('writing-advice')
  await ctx.close()
  record()
  console.log(
    'inspected',
    width,
    'CSS px,',
    measurements.filter((x) => x.width === width).length,
    'screens',
  )
}
try {
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
    [320, 568],
  ])
    await scan(w, h)
  assert.deepEqual(errors, [])
} finally {
  record()
  await browser.close()
}
