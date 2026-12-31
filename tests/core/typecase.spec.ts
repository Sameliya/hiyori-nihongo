import { readRecord } from '../../src/lib/domains'
import type { Page } from '@playwright/test'
import { expect, test } from '../observe'
import { listenForMP3 } from '../media'
import { buildCabinets } from '../../scripts/typecase'
import type { Profile } from '../../src/lib/profile'
import type { TypeRecord } from '../../src/typecase/case'
import type { Tray } from '../../src/typecase/types'

test.use({ isMobile: true, hasTouch: true, screenshot: 'off' })
const cabinets = buildCabinets()
const first = cabinets[0].trays[0]
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tap = (page: Page, name: string) => button(page, name).tap()
const profile = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!))
const progress = async (page: Page, tray = first): Promise<TypeRecord> =>
  JSON.parse(readRecord(await profile(page), 'typecase:v1:' + tray.day + ':' + tray.index)!)

async function layout(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await expect(page.locator('main.typecase')).toHaveClass(/wood-ready/)
}
async function pressBlock(page: Page, glyph: string) {
  const block = page
    .getByRole('group', { name: '选择活字' })
    .getByRole('button', { name: glyph, exact: true })
  await expect(block).toBeEnabled()
  const point = await block.evaluate((el) => {
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
    const r = el.getBoundingClientRect()
    const x = r.left + r.width / 2,
      y = r.top + r.height / 2
    return { x, y, width: r.width, height: r.height, hit: el.contains(document.elementFromPoint(x, y)) }
  })
  expect(point.width).toBeGreaterThanOrEqual(44)
  expect(point.height).toBeGreaterThanOrEqual(44)
  expect(point.hit).toBe(true)
  await page.touchscreen.tap(point.x, point.y)
}

async function pickFour(page: Page, tray: Tray, firstVisit: boolean) {
  const glyphs = tray.sorts.map((s) => s.glyph)
  const bank = page.locator('.set-of-four button')
  const line = page.locator('.printing-line')
  const picked: string[] = []
  await expect(page.locator('.set-of-four b')).toHaveText(glyphs)
  await tap(page, '开始排字')
  for (let i = 0; i < 4; i++) {
    await expect(page.locator('.type-line')).toContainText('第 ' + (i + 1) + '/4 题')
    await expect(bank).toHaveCount(4)
    expect((await bank.allTextContents()).sort()).toEqual(glyphs.toSorted())
    const prompt = await line.textContent()
    const item = tray.sorts.find((t) => t.word.example.replace(t.glyph, '□') === prompt)!
    expect(item, prompt || 'Missing example').toBeDefined()
    const { glyph, word } = item
    await expect(line.locator('.type-space')).toHaveCount(1)
    await expect(page.locator('.type-aid span')).toHaveText(word.reading)
    await layout(page)
    if (firstVisit || glyph === '𠮟') await listenForMP3(page, button(page, '听词音'))
    if (i === 0 && firstVisit) {
      const wrong = glyphs.find((g) => g !== glyph)!
      await pressBlock(page, wrong)
      await expect(page.locator('.wrong-letter')).toContainText(word.zh)
      const before = await progress(page)
      expect(before.current).toMatchObject({ first: wrong, last: wrong, tries: 1, firstHit: false })
      await page.reload()
      await expect(line).toHaveText(prompt!)
      await expect(button(page, wrong)).toBeDisabled()
      await expect(button(page, wrong)).toHaveAttribute('aria-pressed', 'true')
      expect(await progress(page)).toEqual(before)
    }
    await pressBlock(page, glyph)
    await expect(line).toHaveText(word.example)
    await expect(page.locator('.ink-answer')).toHaveText(i === 0 && firstVisit ? '已订正' : '选字正确')
    await expect(page.locator('.type-pron strong')).toHaveText(word.term)
    if (i === 0 && firstVisit) {
      await tap(page, '收藏并加入复习')
      await expect(button(page, '查看收藏')).toBeVisible()
      const saved = await profile(page)
      const key = 'word:' + word.term + '・' + word.reading
      expect(Object.keys(saved.items)).toEqual([key])
      expect(Object.keys(saved.cards)).toEqual([key])
      expect(saved.cards[key]).toMatchObject({ front: word.term, memory: { reps: 0 } })
      await page.reload()
      await tap(page, '查看收藏')
      await expect(page.locator('dialog .collection-entry b')).toHaveText(word.term)
      await tap(page, '关闭')
      expect((await profile(page)).cards).toEqual(saved.cards)
    }
    picked.push(glyph)
    await tap(page, i === 3 ? '印出这一盘' : '下一枚')
  }
  await expect(page.locator('.proof-lines article')).toHaveCount(4)
  await expect(page.locator('.type-marks')).toContainText('首次排对 ' + (firstVisit ? 3 : 4) + '/4 枚')
  expect(picked.toSorted()).toEqual(glyphs.toSorted())
  const printed = await progress(page, tray)
  expect(printed.completed.map((r) => r.last)).toEqual(picked)
  expect(printed.letters).toBe(glyphs.join(''))
  return printed
}

async function spellFour(page: Page, now: number) {
  const input = page.locator('.type-spell input')
  const words: string[] = []
  for (let i = 0; i < 4; i++) {
    await expect(page.locator('.type-line')).toContainText('第 ' + (i + 1) + '/4 题')
    await expect(input).toHaveValue('')
    await expect(page.locator('.type-aid,.type-space')).toHaveCount(0)
    const term = await page.locator('.type-spell label b').textContent()
    const { word } = first.sorts.find((t) => t.word.term === term)!
    await expect(page.locator('.printing-line')).toHaveText(word.example)
    await expect(button(page, '核对读音')).toBeDisabled()
    if (i === 0) {
      await tap(page, '假名键盘')
      await page.locator('.pad-keys').getByRole('button', { name: 'あ', exact: true }).tap()
      await expect(input).toHaveValue('あ')
      await tap(page, '核对读音')
      await expect(page.locator('.wrong-letter')).toContainText(word.reading)
      await page.reload()
      await expect(page.locator('.wrong-letter')).toContainText('刚才写的是「あ」')
      expect((await progress(page)).current).toMatchObject({
        first: 'あ',
        firstHit: false,
        assisted: false,
        tries: 1,
      })
    } else if (i === 1) {
      await tap(page, '看读音（记为使用提示）')
      await expect(page.locator('.type-aid span')).toHaveText(word.reading)
      await page.reload()
      await expect(page.locator('.type-aid span')).toHaveText(word.reading)
      expect((await progress(page)).help).toBe(true)
    }
    if (i < 2) await listenForMP3(page, button(page, '听词音'))
    const value = term === '毎月' ? 'まいげつ' : word.reading
    await input.fill(value)
    await tap(page, '核对读音')
    await expect(page.locator('.ink-answer')).toHaveText(i === 0 ? '已订正' : '读音正确')
    if (term === '毎月') await expect(page.locator('.word-printed')).toContainText('「まいげつ」也可以')
    await listenForMP3(page, button(page, '听例句'))
    expect((await progress(page)).current).toMatchObject({
      last: value,
      firstHit: i >= 2,
      assisted: i === 1,
      tries: i === 0 ? 2 : 1,
      at: now,
    })
    await tap(page, i === 3 ? '收好字盘' : '下一枚')
    words.push(word.term)
  }
  expect(words.sort()).toEqual(first.sorts.map((t) => t.word.term).sort())
  await expect(page.locator('.workbench h1')).toHaveText('四个词已练完')
  await expect(page.locator('.type-marks')).toContainText('独立写对 2/4 个词的读音')
}

for (const [width, height] of [
  [320, 568],
  [390, 844],
] as const) {
  test(
    '活字房 · ' + width + 'px 触屏拣字，离线恢复错答、保存词卡及隔日读音',
    async ({ page, context }) => {
      test.setTimeout(95000)
      const now = Date.parse('2027-01-13T13:18:00+08:00')
      const tomorrow = now + 86400000
      await context.clock.setFixedTime(now)
      await page.setViewportSize({ width, height })
      await page.goto('/#typecase/1')
      await expect(page.locator('.status-dot.ready')).toBeVisible()
      await expect(page.locator('.type-title')).toContainText('已排 0/2136 字')
      await expect(page.locator('.type-drawer')).toHaveCount(5)
      await tap(page, '更多')
      await page.getByRole('button', { name: /离线课件/ }).tap()
      await page.getByLabel('下载范围').selectOption('0')
      await tap(page, '下载九州课件与音频')
      await expect(button(page, '九州音频已存好')).toBeDisabled({ timeout: 35000 })
      await tap(page, '关闭')
      await context.setOffline(true)
      try {
        await page.reload()
        await expect(page.locator('.type-woodshop img[src]')).toBeVisible()
        await layout(page)
        await page.locator('.type-drawer').first().tap()
        await expect(page).toHaveURL(/#typecase\/1\/1$/)
        const printed = await pickFour(page, first, true)
        expect(printed.printedAt).toBe(now)
        expect(printed.completed[0].tries).toBe(2)
        const { cards, items } = await profile(page)
        await context.clock.setFixedTime(tomorrow - 1)
        await page.reload()
        await expect(page.locator('.type-until')).toContainText('后可写读音')
        await expect(page.locator('.type-spell')).toHaveCount(0)
        await tap(page, '全部字盘')
        const state = page.locator('.type-drawer .drawer-label').first()
        await expect(state).toHaveText('已排')
        await expect(page.locator('.type-shortcuts button')).toHaveCount(0)
        await context.clock.setFixedTime(tomorrow)
        await page.reload()
        await expect(state).toHaveText('写读音')
        await tap(page, '练习读音（1 盘）')
        await spellFour(page, tomorrow)
        const done = await progress(page)
        expect(done.completed).toHaveLength(8)
        expect(done.completed.slice(0, 4)).toEqual(printed.completed)
        await page.reload()
        await expect(page.locator('.proof-lines article')).toHaveCount(4)
        await expect(page.locator('.proof-lines')).toContainText('首次写成「あ」')
        await expect(page.locator('.proof-lines')).toContainText('看过提示')
        await tap(page, '查看收藏')
        await expect(page.locator('dialog .collection-entry')).toHaveCount(1)
        await tap(page, '关闭')
        await tap(page, '全部字盘')
        await expect(state).toHaveText('已完成')
        await expect(page.locator('.type-title')).toContainText('已排 4/2136 字')
        await expect(page.locator('.type-stats')).toContainText(
          '首次排对 3/4 枚。隔天复习时，独立写对 2/4 个词的读音。',
        )
        expect(await progress(page)).toEqual(done)
        const end = await profile(page)
        expect(end.cards).toEqual(cards)
        expect(end.items).toEqual(items)
        expect(end.steps).toEqual({})
        await layout(page)
      } finally {
        await context.setOffline(false)
      }
    },
  )
}

test('活字房 · 字形检索映射及 𠮟（U+20B9F）排字、原声和刷新', async ({ page }) => {
  test.setTimeout(50000)
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/#typecase/1')
  const search = page.getByLabel('查找常用汉字')
  const result = page.locator('.type-found')
  await search.fill('あ')
  await expect(page.locator('.type-none')).toBeVisible()
  for (const [alias, glyph] of [
    ['剥', '剝'],
    ['填', '塡'],
    ['頬', '頰'],
    ['叱', '𠮟'],
  ]) {
    const tray = cabinets.flatMap((c) => c.trays).find((t) => t.sorts.some((s) => s.glyph === glyph))!
    for (const text of [alias, glyph]) {
      await search.fill(text)
      await expect(result.locator('b')).toHaveText(glyph)
      await expect(result).toContainText(
        '在第 ' + String(tray.day).padStart(2, '0') + ' 站第 ' + (tray.index + 1) + ' 盘',
      )
    }
  }
  await result.tap()
  await expect(page).toHaveURL(/#typecase\/100\/6$/)
  await expect(page.locator('.set-of-four b').last()).toHaveText('\u{20B9F}')
  const printed = await pickFour(page, cabinets[99].trays[5], false)
  expect([...printed.letters]).toEqual(['逓', '錮', '頰', '𠮟'])
  await page.reload()
  const line = page.locator('.proof-lines article').filter({ hasText: '𠮟る' })
  await expect(line).toHaveCount(1)
  await expect(line.locator('.type-pron p')).toHaveText('しかる')
  await listenForMP3(page, line.getByRole('button', { name: '听例句' }))
  await layout(page)
})
