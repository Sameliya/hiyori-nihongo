// Walk the shipped Japanese material through the mobile UI with an empty book.
// Deliberately use the answer key. This tests delivery, never learner ability.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium, webkit, expect, type Locator } from '@playwright/test'
import { society } from '../content/edition/society'
import { science } from '../content/edition/science'
import { business } from '../content/edition/business'
import { debate } from '../content/edition/debate'
import { society as socialReports } from '../content/features/society'
import { science as scienceReports } from '../content/features/science'
import { business as businessReports } from '../content/features/business'
import { debate as debates } from '../content/features/debate'
import { desks } from '../src/edition/types'
import { lineup, issues, checked } from '../src/edition/lineup'
import { fragments } from '../src/edition/engine'
import { pairKey } from '../src/edition/feature'
import { quietMedia, quiet } from './quiet-media.mjs'
import { saved } from '../tests/regional-actions'

assert(quiet)
const port = Number(process.env.HIYORI_PORT ?? 5198)
assert(Number.isInteger(port) && port > 0 && port <= 65535)
const baseURL = 'http://127.0.0.1:' + port
const useWebkit = process.argv.includes('--webkit')
const viewport = useWebkit ? { width: 390, height: 844 } : { width: 320, height: 568 }
const browser = await (useWebkit ? webkit : chromium).launch(
  useWebkit ? {} : { args: ['--mute-audio', '--disable-audio-output'] },
)
const edition = { society, science, business, debate }
const articles = lineup(desks.flatMap((desk) => edition[desk].map((row) => ({ ...row, desk })))).flat()
const pairs = [...socialReports, ...scienceReports, ...businessReports, ...debates].sort(
  (a, b) => a.id - b.id,
)
assert.equal(articles.length, 160)
assert.equal(pairs.length, 10)
const version = readFileSync('dist/sw.js', 'utf8').match(/hiyori-[0-9a-f]{16}/)?.[0]
assert(version)
const faults: string[] = []
const context = await browser.newContext({
  baseURL,
  viewport,
  isMobile: true,
  hasTouch: true,
  reducedMotion: 'reduce',
  locale: 'zh-CN',
})
await quietMedia(context)
const page = await context.newPage()
page.setDefaultTimeout(10000)
page.on('pageerror', (err) => faults.push(err.message))
page.on('response', (response) => {
  if (response.status() >= 400) faults.push(String(response.status()) + ' ' + response.url())
})
const button = (name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const tap = async (element: Locator) => {
  await element.first().waitFor()
  await element.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await element.tap()
}
const press = (name: string | RegExp) => tap(button(name))
const choose = (answer: string) =>
  tap(page.locator('.ed-options button').filter({ has: page.getByText(answer, { exact: true }) }))
const size = async () => {
  const overflow = await page.evaluate(async () => {
    await document.fonts.ready
    return document.documentElement.scrollWidth - innerWidth
  })
  assert.equal(overflow, 0, page.url())
}
let citations = 0
try {
  assert.equal(
    (await (await fetch(baseURL + '/sw.js')).text()).match(/hiyori-[0-9a-f]{16}/)?.[0],
    version,
  )
  await page.goto('/#edition')
  await page.locator('.status-dot.ready').waitFor()
  assert.equal(await page.evaluate(() => Reflect.get(window, '__hiyoriTestMedia')), 'simulated')
  await press('更多')
  await press(/离线课件/)
  await page.getByLabel('下载范围').selectOption('-2')
  await press('下载文字课件')
  await button('文字课件已存好').waitFor({ timeout: 60000 })
  await press('关闭')
  await context.setOffline(true)
  await page.reload()
  await page.locator('.ed-mast').waitFor()
  assert.equal(await page.evaluate(() => navigator.onLine), false)
  console.log(version, browser.browserType().name(), viewport, 'offline')
  await press('领取下一篇')
  for (const [index, row] of articles.entries()) {
    const n = (index % 20) + 1,
      issue = Math.floor(index / 20)
    await expect(page.locator('.ed-heading h1')).toHaveText(row.title)
    if (row.mode === 'listen') {
      await expect(page.locator('.ed-listen')).toContainText('重听或看稿都记为使用辅助')
      await expect(button('听来稿')).toBeVisible()
      await expect(page.locator('.ed-options')).toHaveCount(0)
      await press('看原稿')
    }
    await size()
    await choose(row.options[row.key])
    await press('提交答案')
    if (n === 9) {
      // The button starts a transaction. Only the evidence screen confirms the write.
      await expect(page.locator('.ed-quotes')).toBeVisible()
      await page.reload()
    }
    const list = page.locator('.ed-quotes button')
    await expect(page.locator('.ed-quotes')).toBeVisible()
    await size()
    const proof = fragments(row).flatMap((line, i) => (line.proof ? [i] : []))
    for (const i of useWebkit ? [...proof].reverse() : proof) await tap(list.nth(i))
    await press('确认引文')
    await expect(page.locator('.ed-stamp')).toContainText('引文首次选对')
    const marks = await page.locator('.ed-text mark').allTextContents()
    assert.deepEqual(marks.sort(), [row.proof, ...(row.corroboration ?? [])].sort(), row.id)
    citations += marks.length
    if (n === 10) await expect(page.locator('.ed-published')).toContainText('校样过半')
    if (n === 20) {
      await expect(page.locator('.ed-published')).toContainText(issues[issue][2])
      console.log('printed', issue + 1, 'articles', index + 1, 'citations', citations)
    }
    await size()
    if (index < articles.length - 1) await press(/^下一篇《/)
  }
  await expect(button('查看 N1 备考记录')).toBeVisible()
  await press('回到编辑部')
  await page.reload()
  await expect(page.locator('.ed-mast')).toContainText('已签发 160/160 篇')
  await press(/^跨文对读/)
  for (const pair of pairs) {
    await tap(page.locator('[data-feature="' + pair.id + '"]'))
    const source = page.locator('.pair-switch button')
    await tap(source.last())
    await size()
    for (const [i, question] of pair.questions.entries()) {
      await choose(question.options[question.key])
      await expect(page.locator('.ed-options [aria-pressed=true]')).toContainText(
        question.options[question.key],
      )
      if (i < 2) await press('去第 ' + (i + 2) + ' 题')
    }
    await press('提交本组答案')
    await expect(page.locator('.ed-stamp')).toContainText('首次交卷答对 3/3 题')
    for (const [i, question] of pair.questions.entries()) {
      await tap(page.locator('.pair-numbers button').nth(i))
      await expect(page.locator('.pair-notes')).toContainText(question.why)
      for (const [side, part] of question.quotes.entries()) {
        await tap(source.nth(side))
        await expect(page.locator('.ed-text mark')).toHaveText(part)
        citations++
        await size()
      }
    }
    await press('回到专题稿')
  }
  await page.reload()
  await expect(page.locator('button[data-feature]')).toHaveCount(10)
  const profile = await saved(page)
  const nodes = profile.knowledge?.nodes ?? {}
  for (const article of articles) {
    const entry = profile.edition?.entries[article.id]
    assert(entry?.filed && entry.first?.hit)
    assert.equal(checked(entry), article.mode === 'read')
    assert.equal(!!nodes['reading:edition:' + article.id], article.mode === 'read')
  }
  for (const pair of pairs) {
    assert.deepEqual(profile.features?.[pair.id].correct, [true, true, true])
    for (const i of [0, 1, 2]) assert(nodes[pairKey(pair.id, i)])
  }
  assert.equal(Object.keys(nodes).length, 150)
  assert.deepEqual(profile.scores, [])
  assert.deepEqual(profile.attempts, {})
  assert.equal(citations, 273)
  assert.deepEqual(faults, [])
  console.log(
    'Passed offline: 8 issues, 120 readings, 40 scripts, 30 paired questions, 273 quotes, 150 reading nodes, no exam results',
  )
} catch (error) {
  console.error(page.url(), faults.slice(0, 3))
  throw error
} finally {
  await browser.close()
}
