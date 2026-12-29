// Phone-only, with no native media. Start with an empty profile, save each
// weekly paper, disconnect before answering and collect its sentence offline.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { chromium, webkit, expect } from '@playwright/test'
import { quiet, quietMedia } from './quiet-media.mjs'
import { readSources } from './parse'
import { bossDays } from '../src/lib/course'
import type { Profile } from '../src/lib/profile'

assert(quiet, 'Only run this UI check with simulated media')
const { weekly } = readSources()
const out = process.env.SCREEN_DIR
if (out) mkdirSync(out, { recursive: true })
const baseURL = 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5196)
const compact = process.argv.includes('--compact')
const width = compact ? 320 : 390
const engine = process.argv.includes('--webkit') ? webkit : chromium
const browser = await engine.launch(
  engine === chromium ? { args: ['--mute-audio', '--disable-audio-output'] } : {},
)
const ctx = await browser.newContext({
  baseURL,
  locale: 'zh-CN',
  hasTouch: true,
  isMobile: true,
  viewport: { width, height: compact ? 568 : 844 },
  reducedMotion: 'reduce',
})
await quietMedia(ctx)
const page = await ctx.newPage()
page.setDefaultTimeout(12000)
const errors: string[] = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname)
})
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}') as Profile)
const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
async function photo(name: string, selector: string) {
  if (!out) return
  await page
    .locator(selector)
    .first()
    .evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - 72, behavior: 'instant' }))
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      Array.from(document.images)
        .filter((i) => i.src)
        .map((i) => i.decode()),
    )
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
  await page.screenshot({
    path: join(out, width + '-' + name + '.jpg'),
    type: 'jpeg',
    quality: 68,
    animations: 'disabled',
  })
}
try {
  await page.goto('/#keepsakes')
  assert.equal(await page.evaluate(() => Reflect.get(window, '__hiyoriTestMedia')), 'simulated')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await page.locator('.pin-collection').tap()
  await expect(page.locator('.week-piece img[src]')).toHaveCount(14)
  for (const [index, day] of bossDays.entries()) {
    const id = 'boss' + day
    const { questions, postscript: note, title } = weekly[id]
    const piece = page.locator('.week-piece').nth(index)
    await expect(piece).toContainText(title)
    await ctx.setOffline(false)
    await piece.tap()
    await expect(page.locator('.weekly-cover')).toContainText(note.intro)
    await expect(page.locator('.pin-back')).toHaveCount(0)
    await tap('保存本周试卷和录音')
    await expect(page.getByText('周测材料已存好')).toBeDisabled({ timeout: 25000 })
    await ctx.setOffline(true)
    await page.reload()
    await tap('自由练习')
    const card = page.locator('.question-card')
    for (const [i, q] of questions.entries()) {
      if (i) await tap('下一题')
      const answer = card
        .locator('.answer')
        .filter({ has: page.getByText(q.answers[0], { exact: true }) })
      await expect(answer).toHaveCount(1)
      if (q.bank === '听力') {
        await tap('播放听力')
        await expect.poll(async () => (await state()).attempts[id].played).toContain(i)
      }
      await answer.tap()
      await expect(answer).toHaveAttribute('aria-pressed', 'true')
    }
    await tap('交卷')
    await tap('确认交卷')
    await expect(page.getByTestId('score')).toHaveText('100 / 100')
    await expect(page.locator('.week-print img[src]')).toBeVisible()
    const back = page.locator('.pin-back')
    await expect(back).toContainText(note.cue)
    await expect(back).not.toContainText(note.jp)
    if (day === 7) await photo('earned', '.weekly-tally')
    await tap('翻看章背')
    await expect(back).toContainText(note.jp)
    await expect(back).toContainText(note.zh)
    await expect(back.locator('mark')).toHaveText(note.focus)
    await expect(back).toContainText(note.reading)
    if (day === 7 || day === 98) await photo('note-' + day, '.weekly-tally')
    await back.locator('.pin-grammar').tap()
    await expect(back.getByText(note.help.example, { exact: true })).toBeVisible()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
    if (day === 7 || day === 98) {
      const scan = await new AxeBuilder({ page })
        .include('.weekly-tally')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      assert.deepEqual(
        scan.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
        [],
      )
    }
    if (day === 7) await photo('note-help', '.pin-line')
    await back.locator('.pin-grammar').tap()
    await tap('收藏并复习')
    await expect(back.getByRole('button', { name: '已加入复习' })).toBeDisabled()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
    await tap('查看周测纪念章')
    await expect(page.locator('.week-piece.received')).toHaveCount(index + 1)
    const p = await state()
    assert.equal(p.cards['week-pin:' + day].front, note.cue)
    assert.equal(p.scores[0].id, id)
    assert.equal(p.scores[0].passed, true)
    assert.deepEqual(p.steps, {})
    console.log('Week', index + 1, title)
  }
  await page.reload()
  await expect(page.locator('.week-piece.received img[src]')).toHaveCount(14)
  await expect(page.locator('.week-heading')).toContainText('已收 14 / 14')
  await photo('all-pins', '.week-heading')
  const complete = await state()
  assert.equal(complete.scores.length, 14)
  assert.equal(Object.keys(complete.cards).length, 14)
  assert.equal(Object.keys(complete.items).length, 14)
  assert.deepEqual(errors, [])
  console.log(
    'Passed',
    width,
    engine.name(),
    '196 choices, 28 simulated completions, 14 pins and cards, offline reload',
  )
} finally {
  await browser.close()
}
