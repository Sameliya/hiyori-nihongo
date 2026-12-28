import { test, expect, record } from '../observe'
import type { Page } from '@playwright/test'
const base = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first()
const size = (page: Page, width: number, height: number) => page.setViewportSize({ width, height })
async function land(page: Page, day: number) {
  await page.goto('/#map/' + day)
  await expect(page.locator('.ticket-ordinal')).toContainText(String(day).padStart(2, '0'))
  await page.locator('.landscape').evaluate((img) => (img as HTMLImageElement).decode())
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
}
function widthCheck(page: Page) {
  return page.evaluate(() => ({
    width: innerWidth,
    overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    controls: [...document.querySelectorAll<HTMLElement>('button,textarea,input,select')]
      .filter((el) => {
        const b = el.getBoundingClientRect()
        if (!b.width || !b.height || el.closest('.canvas-world')) return false
        return b.left < -1 || b.right > innerWidth + 1
      })
      .map((el) => el.getAttribute('aria-label') || el.innerText.trim().slice(0, 24)),
  }))
}
function geometry(page: Page) {
  return page.evaluate(() => {
    const targets = [
      ...document.querySelectorAll<HTMLElement>(
        '.pin,.boss-tag,.pin-shiba,.map-range,.zoom-tools,.locate,.region-tag',
      ),
    ].filter((el) => el.getBoundingClientRect().width)
    const overlap: { a: string; b: string; area: number }[] = []
    const name = (el: Element) => el.textContent?.trim() || el.getAttribute('class') || 'image'
    for (const [i, el] of targets.entries()) {
      const a = el.getBoundingClientRect()
      for (const other of targets.slice(i + 1)) {
        const parent = el.closest('.pin-wrap')
        if (parent && parent === other.closest('.pin-wrap')) continue
        const b = other.getBoundingClientRect()
        const area =
          Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) *
          Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
        if (area > 200) overlap.push({ a: name(el), b: name(other), area: Math.round(area) })
      }
    }
    const pins = targets
      .filter((el) => el.matches('.pin,.boss-tag'))
      .map((el) => {
        const r = el.getBoundingClientRect(),
          x = r.left + r.width / 2,
          y = r.top + r.height / 2
        const top = document.elementFromPoint(x, y)
        return {
          label: name(el),
          x,
          y,
          hit: !!top && el.contains(top),
          overlay: top?.closest('button,div')?.getAttribute('class'),
        }
      })
    return { overlap, pins }
  })
}

test('D 地图响应式、节点操作、缩放拖动及减弱动画', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const [w, h] of [
    [1440, 960],
    [1024, 900],
    [768, 1024],
    [390, 844],
    [320, 740],
  ]) {
    await size(page, w, h)
    await land(page, 1)
    const bounds = await widthCheck(page)
    const map = await geometry(page)
    await record(page, 'D-map-' + w, { bounds, map })
    expect.soft(bounds.overflow).toBe(0)
    expect.soft(bounds.controls).toEqual([])
    expect.soft(map.pins.filter((p) => !p.hit)).toEqual([])
    expect.soft(map.pins.length).toBeGreaterThanOrEqual(7)
  }
  await size(page, 1440, 960)
  const loc = page.locator('.canvas-world')
  const before = await loc.boundingBox()
  await base(page, '放大地图').click()
  await base(page, '放大地图').click()
  const enlarged = await loc.boundingBox()
  expect(enlarged!.width).toBeGreaterThan(before!.width * 1.45)
  const m = page.locator('.terrain'),
    r = (await m.boundingBox())!
  const x = r.x + r.width * 0.45,
    y = r.y + r.height * 0.42
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 100, y + 85, { steps: 10 })
  await page.mouse.up()
  const shifted = await loc.boundingBox()
  expect.soft(Math.abs(shifted!.x - enlarged!.x)).toBeGreaterThan(40)
  await record(page, 'D-zoom-pan', { before, enlarged, shifted })
  await base(page, '适应窗口').click()
  expect.soft((await loc.boundingBox())!.width).toBeCloseTo(before!.width, 1)
  await page.locator('.pin').nth(2).click()
  await expect(page.locator('.ticket-ordinal')).toContainText('03')
  await base(page, '开始学习').click()
  await expect(page.locator('h1')).toContainText('港口的两张船票')
})

test('D 首领、关底和向导不会被移动控件盖住，中心可点击', async ({ page }) => {
  for (const w of [320, 390]) {
    await size(page, w, w === 320 ? 740 : 844)
    for (const day of [7, 35, 49, 56, 63, 84, 95, 100]) {
      await land(page, day)
      const rects = await geometry(page)
      if (w === 320 || [49, 56].includes(day)) await record(page, 'D-overlap-' + w + '-' + day, rects)
      expect.soft(rects.overlap, w + 'px 第 ' + day + ' 天，标签、向导与按钮交叉').toEqual([])
      expect
        .soft(
          rects.pins.filter((p) => !p.hit),
          w + 'px 第 ' + day + ' 天，点击会落在其他元素',
        )
        .toEqual([])
      if (day === 49) {
        const tag = rects.pins.find((p) => p.label.includes('BOSS'))
        expect(tag).toBeTruthy()
        await page.mouse.click(tag!.x, tag!.y)
        await page.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            ),
        )
        const title = await page.locator('h1').first().innerText()
        await record(page, 'D-boss49-hit-' + w, { tag, title })
        expect.soft(title, '首领标签点击应进入第 7 周挑战').toMatch(/第\s*7\s*周/)
      }
    }
  }
})

test('D 周战与级别模考同时落在 Day 35 时保留两条路径', async ({ page }) => {
  await land(page, 35)
  const text = await page.locator('.journey').innerText()
  await record(page, 'D-day35-both', { text })
  expect.soft(text).toContain('N4 模考')
  expect.soft(text, '第5周应同时可达首领战').toMatch(/BOSS|挑战本周首领|第\s*5\s*周|本周首领战/)
})
test('D 个人菜单可退出，换页后不遮挡', async ({ page }) => {
  await size(page, 390, 844)
  await land(page, 1)
  await base(page, '个人菜单').click()
  await expect(page.locator('.profile-pop')).toBeVisible()
  await page.keyboard.press('Escape')
  const open = await page.locator('.profile-pop').isVisible()
  await record(page, 'D-menu-escape', { stillOpen: open })
  expect.soft(open, '个人菜单应响应 Escape').toBe(false)
  if (!open) await base(page, '个人菜单').click()
  await base(page, '模拟考').click()
  await expect(page.getByRole('heading', { name: '阶段模拟考' })).toBeVisible()
  const overlay = await page.locator('.profile-pop').isVisible()
  await record(page, 'D-menu-navigation', { stillOpen: overlay })
  expect.soft(overlay, '切页后不应继续遮住模拟卷').toBe(false)
})

test('D 全部关卡搜索的東京与东京、Day 95 长文和作文小屏排版', async ({ page }) => {
  await size(page, 390, 844)
  await land(page, 1)
  await base(page, '全部关卡').click()
  const query = page.getByLabel('查找关卡')
  await query.fill('東京')
  const native = await page.locator('.jump-grid button').allInnerTexts()
  await record(page, 'D-search-jp', { native })
  await query.fill('东京')
  const chinese = await page.locator('.jump-grid button').allInnerTexts()
  expect.soft(native, '空态推荐的東京应当与东京有相同结果').toEqual(chinese)
  expect(chinese.length).toBeGreaterThanOrEqual(15)
  await query.fill('95')
  await page.getByText('被删掉的十一秒', { exact: true }).click()
  await base(page, '开始学习').click()
  await page.getByText('分级精读', { exact: true }).first().click()
  await base(page, '点亮全句').click()
  await expect(page.locator('.parsed .lit')).toHaveCount(13)
  for (const [w, h] of [
    [320, 740],
    [390, 844],
    [768, 1024],
    [1024, 900],
    [1440, 960],
  ]) {
    await size(page, w, h)
    await page.locator('.breakdown').evaluate((e) => e.scrollIntoView({ block: 'center' }))
    const layout = await widthCheck(page)
    expect.soft(layout.overflow).toBe(0)
    expect.soft(layout.controls).toEqual([])
    if (w === 320 || w === 1440) await record(page, 'D-syntax-' + w, layout)
  }
  await size(page, 320, 740)
  await page.getByText('主动写作', { exact: true }).first().click()
  await base(page, '作文').click()
  const field = page.getByLabel('在这里写下你的作文')
  await field.fill('記録の対象を再考する。'.repeat(45))
  await base(page, '提交作文').click()
  await page
    .locator('.correction')
    .first()
    .evaluate((e) => e.scrollIntoView({ block: 'start' }))
  const layout = await widthCheck(page)
  await record(page, 'D-essay-320', layout)
  expect.soft(layout.overflow).toBe(0)
  expect.soft(layout.controls).toEqual([])
})

test('D 在地图上切换路线后刷新应保留所选关卡', async ({ page }) => {
  await land(page, 35)
  await base(page, '下一段路线').click()
  await expect(page.locator('.ticket-ordinal')).toContainText('36')
  const before = await page.locator('.ticket-ordinal').innerText()
  const path = new URL(page.url()).hash
  await page.reload()
  await page.locator('.ticket-ordinal').waitFor()
  const after = await page.locator('.ticket-ordinal').innerText()
  await record(page, 'D-reload', { before, path, after })
  expect.soft(after, '地图当前路线与重开位置应保持一致').toEqual(before)
})
