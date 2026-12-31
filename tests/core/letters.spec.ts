import { test, expect } from '../observe'
import { chapters } from '../../src/story/chapters'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
test('沿途来信 · 手机从手帐进入 17 章，订正、回看、刷新及终章交接', async ({ page }) => {
  test.setTimeout(80000)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const receipt = page.locator('.post-receipt')
  await page.goto('/')
  await expect(page.locator('.start-zero')).toBeInViewport()
  await button('信箱').click()
  await expect(page.locator('.mail-row')).toHaveCount(17)
  await button('拆开下一封信').click()
  for (const ch of chapters) {
    await expect(page.locator('main h1')).toHaveText(ch.title)
    if (ch.end === 100) {
      await expect(page.getByText(ch.letter)).toHaveCount(0)
      await button('直接去教室门口').click()
      await button('駅なら、あの道をまっすぐです。').click()
      await button('带他去车站，查回程班次').click()
      await expect(page.locator('.post-warn')).toContainText('他没有问班次')
      await page.reload()
      await expect(page.getByText(ch.letter)).toHaveCount(0)
      await button('回去前，陪他找能给母亲打电话的地方').click()
    }
    await expect(page.locator('.post-original')).toBeVisible()
    const body = await page.locator('.post-original').evaluate((el) => {
      const copy = el.cloneNode(true) as HTMLElement
      copy.querySelectorAll('rt').forEach((n) => n.remove())
      return copy.textContent
    })
    expect(body).toBe(ch.letter)
    await expect(page.locator('.letter-art')).toHaveAttribute('src', /^blob:/)
    if (ch.start === 1) {
      await button('两个饭团').click()
      await button('寄出回信').click()
      await expect(page.locator('.post-warn')).toHaveText(ch.task.hint)
      await page.reload()
      await expect(button('两个饭团')).toHaveAttribute('aria-pressed', 'true')
    }
    for (const index of ch.task.answer) {
      const choice = button(ch.task.choices[index])
      await choice.click()
      await expect(choice).toHaveAttribute('aria-pressed', 'true')
    }
    await button('寄出回信').click()
    await expect(receipt).toContainText(ch.item)
    if (ch.start === 1) {
      await button('查看译文').click()
      await expect(page.getByText(ch.translation)).toBeVisible()
      await page.reload()
      await expect(receipt).toContainText('修改 1 次')
      await expect(receipt).not.toContainText('看过译文')
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
    await receipt.locator('.post-primary').click()
  }
  await expect(button('作文')).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(/#lesson\/100\/4$/)
  await expect(page.locator('.jp-input textarea')).toBeVisible()
  await page.goto('/#letters')
  await expect(page.locator('.mail-row.sealed')).toHaveCount(chapters.length)
})

test('窄屏手帐可按邮戳和章名翻页，翻页不会改写上次学习的课程', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  for (const [term, day] of [
    ['五箇山', 57],
    ['东口那块接站牌', 29],
    ['北海道', 78],
    ['第 7 课', 7],
  ] as const) {
    await button('目录').click()
    await page.getByLabel('查找课程').fill(term)
    await page.locator('.jump-row').first().click()
    await expect(page.locator('.journal-day')).toHaveText('第 ' + String(day).padStart(2, '0') + ' 站')
    await expect(page.locator('.journal-photo img[src]')).toBeVisible()
    const bottom = (await page.locator('.main-nav').boundingBox())!.y
    const action = (await page.locator('.journal-start').boundingBox())!
    expect(action.y + action.height).toBeLessThanOrEqual(bottom)
  }
  await page.getByRole('button', { name: '日和日语 首页', exact: true }).click()
  await expect(page.locator('.journal-day')).toHaveText('第 01 站')
  await page.locator('.start-known').tap()
  await button('回到手帐').tap()
  await page.locator('.journal-start').tap()
  await expect(page.locator('.platform-calls button')).toHaveCount(2)
})
