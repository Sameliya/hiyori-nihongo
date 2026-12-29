import { quietMedia } from './quiet-media.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { openRoute, phoneRoutes, settled } from './screens.mjs'

const release = createHash('sha256').update(readFileSync('dist/sw.js')).digest('hex').slice(0, 16)
const mobile = process.env.HIYORI_MOBILE === '1'
const base = process.env.HIYORI_URL || 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5198) + '/'
const out = process.argv[2] || 'docs/evidence/accessibility'
mkdirSync(out, { recursive: true })
const options = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const routes = [
  ['', '.journal-photo img[src]', 'journal'],
  ...phoneRoutes,
  ['postmap/41', '.postal-stop', 'postmap-west'],
  ['map', '.start-lesson', 'home'],
  ['kana', '.kana-work', 'kana'],
  ['lesson/1/0', '.grammar-block', 'day1'],
  ['lesson/95/3', '.reading .japanese', 'reading'],
  ['lesson/45/1', '.jp-input textarea', 'dictation'],
  ['lesson/62/4', '.writing-tabs', 'writing'],
  ['practice', '.practice-grid', 'practice'],
  ['sound-laws', '.sound-card', 'sound-laws'],
  ['contrast', '.compare-card', 'contrast'],
  ['exam', '.exam-row', 'exam'],
  ['exam/N1', '.exam-start-strip', 'n1'],
  ['review', '.review .paper', 'review'],
]
const interactions = [
  ['journal/3', '.journal-start', 'sound-controls'],
  ['journal/4', '.journal-start', 'pilot-controls'],
  ['lesson/100/3', '.clue-entry', 'clipping'],
  ['duty/unzen', '.duty-intro .post-primary', 'duty-call'],
  ['duty/kobe', '.duty-intro .post-primary', 'duty-desk'],
  ['exam/boss14', '.weekly-cover', 'weekly-test'],
]
const tools = [
  ['map/14', '.start-lesson', 'mobile'],
  ['map/49', '.start-lesson', 'tools'],
]
assert.equal(new Set([...routes, ...tools].map(([hash]) => hash)).size, routes.length + tools.length)

const results = []
const browser = await chromium.launch()
async function scan(width, height, checks) {
  const touch = width < 600
  const ctx = await browser.newContext({
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    locale: 'zh-CN',
    reducedMotion: 'reduce',
  })
  await quietMedia(ctx)
  const page = await ctx.newPage()
  page.setDefaultTimeout(12000)
  for (const [route, selector, label] of checks) {
    await openRoute(page, base, route, selector)
    if (label === 'sound-controls' || label === 'pilot-controls') {
      await page.getByRole('button', { name: '个人菜单', exact: true }).tap()
      await page.getByRole('button', { name: '设置与 AI', exact: true }).tap()
      await page
        .locator(label === 'sound-controls' ? '.travel-sounds summary' : '.pilot-settings summary')
        .tap()
      await settled(page)
    }
    if (label === 'clipping') {
      await page.getByRole('button', { name: '夹一句原文', exact: true }).tap()
      await page.locator('.clue-fragment').nth(1).tap()
      await settled(page)
    }
    if (label === 'weekly-test') {
      await page.getByRole('button', { name: '自由练习', exact: true }).tap()
      await page.locator('.question-card h3').waitFor()
      await settled(page)
    }
    if (label === 'duty-call' || label === 'duty-desk') {
      await page.locator('.duty-intro .post-primary').tap()
      await page.getByRole('button', { name: '看原文', exact: true }).tap()
      await page.locator('.duty-transcript').waitFor()
      if (label === 'duty-desk') {
        const q = JSON.parse(readFileSync('content/duty/kobe.json', 'utf8'))
        await page.getByText(q.call.options[q.call.correct], { exact: true }).tap()
        await page.getByRole('button', { name: '照这个办', exact: true }).tap()
        await page.getByRole('button', { name: '拆开来信', exact: true }).tap()
        await page.locator('.duty-passage').first().tap()
      }
      await settled(page)
    }
    if (label === 'tools') {
      const button = page.getByRole('button', { name: '工具', exact: true }).first()
      if (touch) await button.tap()
      else await button.click()
      await page.locator('dialog[open] .tool-groups').waitFor()
      await settled(page)
    }
    const record = await new AxeBuilder({ page }).withTags(options).analyze()
    const issues = record.violations.map((v) => ({
      id: v.id,
      severity: v.impact,
      info: v.help,
      count: v.nodes.length,
      nodes: v.nodes.map((n) => ({ selector: n.target, detail: n.failureSummary })),
    }))
    results.push({
      label,
      route,
      width,
      height,
      version: record.testEngine.version,
      passed: record.passes.length,
      incomplete: record.incomplete.map((r) => r.id),
      issues,
    })
    console.log(width, label, JSON.stringify(issues.map((i) => [i.id, i.count, i.nodes[0]])))
    writeFileSync(out + '/scan.json', JSON.stringify({ release, options, results }, null, 2))
  }
  await ctx.close()
}

try {
  if (mobile) {
    for (const [width, height] of [
      [390, 844],
      [320, 568],
    ])
      await scan(width, height, [...routes, ...tools, ...interactions])
  } else {
    await scan(1280, 850, routes)
    await scan(390, 844, tools)
  }
  if (results.some((r) => r.issues.length)) process.exitCode = 1
} finally {
  await browser.close()
}
