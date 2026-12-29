import { test, expect } from '../observe'

test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 568 }, screenshot: 'off' })
for (const [route, title] of [
  ['exam/N1B', '开始限时考试'],
  ['trial/museum', '开始第一次作答'],
]) {
  test('答题时收起站内查词，保存之后手帐有计时书签 · ' + route, async ({ page }) => {
    await page.goto('/#' + route)
    await page.getByRole('button', { name: title, exact: true }).tap()
    await expect(page.locator('.focused-header')).toContainText('交卷后可查词')
    await expect(page.getByRole('button', { name: '查词', exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '工具', exact: true })).toHaveCount(0)
    await page.keyboard.press('/')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.evaluate(() => {
      const q = document.querySelector('[lang=ja].passage,.question-card h3,main.trial [lang=ja]')!
      if (!q) throw Error('Missing assessment text')
      q.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }))
      window.getSelection()!.selectAllChildren(q)
      q.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }))
    })
    await expect(page.locator('.focused-header')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: /保存并(离开|返回)/ }).tap()
    await page.locator('.brand').tap()
    await expect(page.locator('.journal-resume')).toContainText('仍在计时')
    await page.reload()
    await page.locator('.journal-resume').tap()
    await expect(page).toHaveURL('/#' + route)
    await expect(page.locator('.focused-header')).toBeVisible()
  })
}
test('自由练习仍可查词，回到题目后保留作答', async ({ page }) => {
  await page.goto('/#exam/N1C')
  await page.getByRole('button', { name: '自由练习' }).tap()
  const answer = page.locator('.answer').first()
  await answer.tap()
  await page.getByRole('button', { name: '查词', exact: true }).tap()
  await expect(page.getByRole('dialog')).toContainText('日中词典')
  await page.keyboard.press('Escape')
  await expect(answer).toHaveAttribute('aria-pressed', 'true')
})

for (const [route, title] of [
  ['exam/N1C', '开始限时考试'],
  ['trial/museum', '开始第一次作答'],
]) {
  test('暂离试卷仍收起词典和伴学，另一标签已打开的词典也应关闭 · ' + route, async ({ page, context }) => {
    await page.goto('/#' + route)
    const other = await context.newPage()
    await other.goto('/#journal')
    const search = other.getByRole('button', { name: '查词', exact: true })
    await search.tap()
    await other.getByLabel('查词内容').fill('丘陵')
    await expect(other.getByRole('dialog')).toContainText('きゅうりょう')
    await page.getByRole('button', { name: title, exact: true }).tap()
    await expect(other.getByRole('dialog')).toHaveCount(0)
    await expect(search).toHaveCount(0)
    await page.getByRole('button', { name: /保存并(离开|返回)/ }).tap()
    await page.reload()
    await expect(page.locator('.site-header')).toBeVisible()
    await expect(page.getByRole('button', { name: '查词', exact: true })).toHaveCount(0)
    await page.keyboard.press('/')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: '工具', exact: true }).tap()
    const menu = page.getByRole('dialog')
    await expect(menu).toContainText('交卷后可查词')
    await menu.locator('button[aria-controls="tools-study"]').tap()
    await expect(menu.getByRole('button', { name: /日中词典|小晴伴学|语法手册/ })).toHaveCount(0)
    await menu.getByRole('button', { name: /回到答卷/ }).tap()
    await expect(page).toHaveURL('/#' + route)
    await other.reload()
    await other.getByRole('button', { name: /回到.+交卷后可查词/ }).tap()
    await expect(other).toHaveURL('/#' + route)
    await expect(other.locator('.focused-header')).toBeVisible()
  })
}
