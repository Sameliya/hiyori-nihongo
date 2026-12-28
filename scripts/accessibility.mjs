import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import { readFileSync as readReleaseFile } from 'node:fs'
const release = createHash('sha256').update(readReleaseFile('dist/sw.js')).digest('hex').slice(0, 16)
import AxeBuilder from '@axe-core/playwright'
import { writeFileSync, mkdirSync } from 'node:fs'
const out = process.argv[2] || 'docs/evidence/accessibility'
mkdirSync(out, { recursive: true })
const b = await chromium.launch()
try {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 850 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  const options = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
  const results = []
  for (const [route, label] of [
    ['map', 'home'],
    ['kana', 'kana'],
    ['lesson/1/0', 'day1'],
    ['lesson/95/3', 'reading'],
    ['lesson/45/1', 'dictation'],
    ['lesson/62/4', 'writing'],
    ['practice', 'practice'],
    ['sound-laws', 'sound-laws'],
    ['contrast', 'contrast'],
    ['exam', 'exam'],
    ['review', 'review'],
    ['map/14', 'mobile'],
    ['map/49', 'tools'],
  ]) {
    if (label === 'mobile') await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('http://127.0.0.1:' + (process.env.HIYORI_PORT || 5198) + '/#' + route)
    await page.locator('.main-wrap').waitFor()
    await page.locator('.opening').waitFor({ state: 'detached' })
    if (['sound-laws', 'contrast'].includes(route)) await page.locator('.lab-actions').waitFor()
    if (label === 'tools') await page.getByRole('button', { name: '工具', exact: true }).first().click()
    await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
    })
    const record = await new AxeBuilder({ page }).withTags(options).analyze()
    const issues = record.violations.map((v) => ({
      id: v.id,
      severity: v.impact,
      info: v.help,
      count: v.nodes.length,
      nodes: v.nodes.map((n) => ({ selector: n.target, detail: n.failureSummary })),
    }))
    const item = {
      label,
      route,
      version: record.testEngine.version,
      passed: record.passes.length,
      incomplete: record.incomplete.map((r) => r.id),
      issues,
    }
    results.push(item)
    console.log(label, JSON.stringify(issues.map((i) => [i.id, i.count, i.nodes[0]])))
    writeFileSync(out + '/scan.json', JSON.stringify({ release, options, results }, null, 2))
  }
  if (results.some((r) => r.issues.length)) process.exitCode = 1
} finally {
  await b.close()
}
