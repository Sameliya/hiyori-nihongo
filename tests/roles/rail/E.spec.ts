import { test, expect, record } from '../../observe'
test('E 断网快速换区后切换横竖屏，保留站点和之前的听写草稿', async ({ page, context }) => {
  await page.goto('/#lesson/1/1')
  await page.locator('.jp-input textarea').fill('わたしはりんです。')
  await expect(page.locator('.status-dot')).toHaveClass(/ready/, { timeout: 30000 })
  await context.setOffline(true)
  await page.getByRole('button', { name: '返回巡礼地图' }).click()
  for (const i of [4, 2, 0, 3, 1, 4]) await page.locator('.route-tabs button').nth(i).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(page.locator('.landscape')).toHaveAttribute('src', '/art/tokyo-square.webp')
  await page.locator('.landscape').evaluate((el: HTMLImageElement) => el.decode())
  await page.setViewportSize({ width: 1280, height: 820 })
  await expect(page.locator('.landscape')).toHaveAttribute('src', '/art/tokyo.webp')
  await expect(page.locator('.ticket-ordinal')).toContainText('86')
  await record(page, 'E11-switch-offline')
  await page.getByRole('button', { name: '定位', exact: true }).click()
  await expect(page.locator('.ticket-ordinal')).toContainText('01')
  await page.goto('/#lesson/1/1')
  await expect(page.locator('.jp-input textarea')).toHaveValue('わたしはりんです。')
})

test('E 启动器走离线更新入口，首次和断网再次打开都定位到第 95 课', async ({ page, context }) => {
  const response = await page.request.head('/')
  const entry = response.headers()['x-hiyori-entry']
  expect(entry).toMatch(/^\/open\.html\?v=hiyori-[a-f0-9]{16}$/)
  const target = entry + '#map/95'
  for (const offline of [false, true]) {
    await context.setOffline(offline)
    await page.goto(target, { waitUntil: 'commit' })
    await expect(page.locator('.ticket-line')).toBeVisible()
    await expect(page.locator('.ticket-ordinal')).toContainText('95')
    await expect(page.locator('.status-dot')).toHaveClass(/ready/, { timeout: 40000 })
    expect(new URL(page.url()).pathname).toBe('/')
    const key = new URL(page.url()).origin
    expect(await page.evaluate(() => caches.keys())).toEqual([new URL(entry, key).searchParams.get('v')])
  }
  await record(page, 'E12-opener', { entry, offline: await page.evaluate(() => !navigator.onLine) })
})
