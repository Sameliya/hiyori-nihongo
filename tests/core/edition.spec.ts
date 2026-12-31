import type { Page } from '@playwright/test'
import { test, expect } from '../observe'
import { listenForMP3 } from '../media'
import { business } from '../../content/edition/business'
import { society } from '../../content/edition/society'
import { fragments } from '../../src/edition/engine'
import { knowledgeKey } from '../../src/knowledge/schedule'
import type { Profile } from '../../src/lib/profile'

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 320, height: 568 },
  screenshot: 'off',
  reducedMotion: 'reduce',
})
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const profile = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
const pick = (page: Page, text: string) =>
  page
    .locator('.ed-options button')
    .filter({ has: page.getByText(text, { exact: true }) })
    .tap()
const narrow = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
}
const first = society[0]
const listen = society[3]
const lines = fragments(first)
const dispatch = (id: string) => '/#edition/' + id

test('编辑部 · 稿单只展示当期，首次错答和引文提示可恢复，签发不批量记词', async ({ page }) => {
  await page.goto('/#edition')
  const list = page.locator('.ed-run [data-dispatch]')
  await expect(list).toHaveCount(20)
  await expect(page.getByLabel('切换期数').locator('option')).toHaveCount(8)
  await page.getByLabel('切换期数').selectOption('7')
  await expect(list).toHaveCount(20)
  await expect(page.locator('.ed-run')).toContainText('第 8 期稿单')
  await narrow(page)
  await page.getByLabel('切换期数').selectOption('0')
  await page.locator('[data-dispatch="' + first.id + '"]').tap()
  const wrong = first.options[(first.key + 1) % 4]
  await expect(page.locator('.ed-heading')).toContainText(first.title)
  await narrow(page)
  await pick(page, wrong)
  await expect(button(page, '提交答案')).toBeEnabled()
  await page.reload()
  await expect(page.locator('.ed-options button[aria-pressed=true]')).toContainText(wrong)
  await button(page, '提交答案').tap()
  await expect(page.locator('.ed-attempt')).toContainText(wrong)
  await expect(page.locator('.edition')).not.toContainText(first.why)
  await expect(button(page, '请主编圈出原话')).toHaveCount(0)
  await page
    .locator('.ed-quotes button')
    .nth(lines.findIndex((line) => !line.proof))
    .tap()
  await button(page, '确认引文').tap()
  await button(page, '请主编圈出原话').tap()
  await expect(page.locator('.ed-attempt')).toContainText(first.proof)
  await page.reload()
  await narrow(page)
  await pick(page, first.options[first.key])
  await button(page, '提交改稿').tap()
  await expect(page.locator('.ed-stamp')).toContainText('首答有误')
  await expect(page.locator('.ed-stamp')).toContainText('主编已圈出引文')
  await expect(page.locator('.ed-text mark')).toHaveText(first.proof)
  const scheduled = (await profile(page)).knowledge!.nodes
  expect(Object.keys(scheduled)).toEqual(['reading:edition:' + first.id])
  expect(scheduled['reading:edition:' + first.id].weak).toBe(true)
  await page.locator('[data-notation=g0]').tap()
  const grammar = first.patterns[0]
  await pick(page, grammar.gloss)
  await button(page, '核对词句').tap()
  await expect(page.locator('.ed-words')).toContainText('第一次答对')
  await narrow(page)
  await page.reload()
  await page.locator('[data-notation=g0]').tap()
  await expect(page.locator('.ed-words')).toContainText('下次复习')
  await expect(button(page, '核对词句')).toHaveCount(0)
  const p = await profile(page)
  expect(Object.keys(p.knowledge!.nodes)).toEqual([
    'reading:edition:' + first.id,
    knowledgeKey('grammar', grammar.form),
  ])
  expect(p.edition?.entries[first.id].work?.g0.turns).toBe(1)
  expect(p.edition?.entries[first.id].first?.hit).toBe(false)
  await button(page, '回到编辑部').tap()
  await expect(page.locator('.ed-mast')).toContainText(/已签发 1\/160 篇/)
})

test('编辑部 · 听解稿主动看稿作答，文字辅助不生成听力证据', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(dispatch(listen.id))
  await expect(page.locator('.ed-heading')).toContainText('听力来稿')
  await expect(page.locator('.ed-listen')).toContainText('重听或看稿都记为使用辅助')
  await expect(page.locator('.ed-options,.ed-text')).toHaveCount(0)
  await expect(button(page, '听来稿')).toBeVisible()
  await button(page, '看原稿').tap()
  await expect(page.locator('.ed-text')).toContainText(listen.proof)
  await pick(page, listen.options[listen.key])
  await button(page, '提交答案').tap()
  await page
    .locator('.ed-quotes button')
    .nth(fragments(listen).findIndex((line) => line.proof))
    .tap()
  await button(page, '确认引文').tap()
  await expect(page.locator('.ed-stamp')).toContainText('看稿辅助，首答正确')
  await narrow(page)
  const p = await profile(page)
  expect(p.edition?.entries[listen.id].heard).toBe(0)
  expect(Object.keys(p.knowledge?.nodes ?? {})).toHaveLength(0)
})

test('编辑部 · 单稿离线续编，到期从释义回想日语', async ({ page, context }) => {
  test.setTimeout(60000)
  const start = Date.UTC(2027, 2, 8, 8)
  await context.clock.install({ time: start })
  await context.clock.setFixedTime(start)
  await page.goto(dispatch(first.id))
  await page.locator('.status-dot.ready').waitFor()
  await page.locator('.downloads button').filter({ hasText: '保存本稿' }).tap()
  await expect(page.locator('.downloads')).toContainText('稿件已保存')
  await pick(page, first.options[first.key])
  await button(page, '提交答案').tap()
  await expect(page.locator('.ed-quotes')).toBeVisible()
  await context.setOffline(true)
  try {
    await page.reload()
    await page
      .locator('.ed-quotes button')
      .nth(lines.findIndex((line) => line.proof))
      .tap()
    await button(page, '确认引文').tap()
    await page.locator('[data-notation=w0]').tap()
    await button(page, '直接看注释').tap()
    await expect(page.locator('.ed-words')).toContainText('第一次看了注释')
    const word = first.words[0]
    const key = knowledgeKey('word', word.term + '・' + word.reading)
    const due = Date.parse((await profile(page)).knowledge!.nodes[key].memory.due)
    await context.clock.setFixedTime(due + 5)
    await page.reload()
    await button(page, '回到编辑部').tap()
    await page.locator('.ed-review').tap()
    await expect(page).toHaveURL(dispatch(first.id) + '/w0')
    await expect(page.locator('.ed-text')).toHaveCount(0)
    await expect(page.locator('.ed-flash')).toHaveText(word.zh)
    await pick(page, word.term)
    await button(page, '核对词句').tap()
    await expect(page.locator('.ed-words')).toContainText('最近一次答对')
    expect((await profile(page)).knowledge!.nodes[key].memory.reps).toBe(2)
  } finally {
    await context.setOffline(false)
  }
})

test('编辑部 · 原价与运费分开核实，退稿与两处引文在离线重启后保留', async ({ page }) => {
  const d = business[12]
  await page.goto(dispatch(d.id))
  await pick(page, d.options[d.key])
  await button(page, '提交答案').tap()
  await expect(page.locator('.edition')).toContainText(d.evidenceAsk!)
  const target = page.locator('.ed-quotes button')
  const clip = button(page, '确认引文')
  const lines = fragments(d)
  const [a, b] = lines.flatMap((line, i) => (line.proof ? [i] : []))
  await target.nth(a).tap()
  await expect(clip).toBeDisabled()
  const wrong = lines.findIndex((line) => !line.proof)
  await target.nth(wrong).tap()
  await clip.tap()
  await expect(button(page, '请主编圈出原话')).toBeVisible()
  await expect(clip).toBeDisabled()
  await page.reload()
  await target.nth(b).tap()
  await target.nth(a).tap()
  await clip.tap()
  await expect(page.locator('.ed-text mark')).toHaveCount(2)
  await expect(page.locator('.ed-stamp')).toContainText('已重选引文')
  await narrow(page)
  await page.context().setOffline(true)
  try {
    await page.reload()
    await expect(page.locator('.ed-text mark')).toHaveCount(2)
    expect((await profile(page)).edition?.entries[d.id].proof?.count).toBe(2)
  } finally {
    await page.context().setOffline(false)
  }
})

test('编辑部 · 写入锁被占用时刷新可以续交，已确认的判断只记一次', async ({ page, context }) => {
  await page.goto(dispatch(first.id))
  await pick(page, first.options[first.key])
  const submit = button(page, '提交答案')
  await expect(submit).toBeEnabled()
  const initial = (await profile(page)).edition!.entries[first.id]
  expect(initial.pencil).toBe(first.key)
  expect(initial.first).toBeUndefined()
  const other = await context.newPage()
  try {
    await other.goto('/credits.txt')
    await other.evaluate(
      () =>
        new Promise<void>((held) => {
          void navigator.locks.request('hiyori.v1', () => new Promise<void>(() => held()))
        }),
    )
    await submit.tap()
    await expect(submit).toBeDisabled()
    await expect(page.locator('.ed-quotes')).toHaveCount(0)
    await page.reload({ waitUntil: 'domcontentloaded' })
  } finally {
    // Closing the competing tab drops its Web Lock.
    await other.close()
  }
  await expect(submit).toBeEnabled()
  await expect(page.locator('.ed-options [aria-pressed=true]')).toContainText(first.options[first.key])
  expect((await profile(page)).edition!.entries[first.id]).toEqual(initial)
  await submit.tap()
  await expect(page.locator('.ed-quotes')).toBeVisible()
  const locked = (await profile(page)).edition!.entries[first.id]
  expect(locked.rev).toBe(initial.rev + 1)
  expect(locked.first?.hit).toBe(true)
  await page.reload()
  await expect(page.locator('.ed-quotes')).toBeVisible()
  expect((await profile(page)).edition!.entries[first.id]).toEqual(locked)
  await page
    .locator('.ed-quotes button')
    .nth(lines.findIndex((line) => line.proof))
    .tap()
  await button(page, '确认引文').tap()
  await expect(page.locator('.ed-stamp')).toContainText('引文首次选对')
  await page.reload()
  await expect(page.locator('.ed-stamp')).toBeVisible()
  const completed = await profile(page)
  expect(completed.edition!.entries[first.id].first).toEqual(locked.first)
  expect(completed.knowledge!.nodes['reading:edition:' + first.id].memory.reps).toBe(1)
})

test('编辑部 · 整篇听力可离线，听完前不展示答案或写入首答', async ({ page, context }) => {
  test.setTimeout(60000)
  await page.goto(dispatch(listen.id))
  await page.locator('.status-dot.ready').waitFor()
  await page.locator('.downloads button').filter({ hasText: '保存本稿和录音' }).tap()
  await expect(page.locator('.downloads')).toContainText('稿件已保存')
  await context.setOffline(true)
  try {
    await page.reload()
    await expect(page.locator('.ed-options,.ed-text')).toHaveCount(0)
    await listenForMP3(page, button(page, '听来稿'))
    await expect(page.locator('.ed-listen')).toContainText('已听完 1 遍', { timeout: 45000 })
    await expect(page.locator('.ed-text')).toHaveCount(0)
    const row = (await profile(page)).edition?.entries[listen.id]
    expect(row).toMatchObject({ listens: 1, heard: 1, text: false })
    expect(row?.first).toBeUndefined()
    await pick(page, listen.options[listen.key])
    await button(page, '提交答案').tap()
    await expect(page.locator('.ed-quotes')).toBeVisible()
    const p = await profile(page)
    expect(p.edition?.entries[listen.id].first?.hit).toBe(true)
    expect(Object.keys(p.knowledge?.nodes ?? {})).toHaveLength(1)
    await narrow(page)
  } finally {
    await context.setOffline(false)
  }
})
