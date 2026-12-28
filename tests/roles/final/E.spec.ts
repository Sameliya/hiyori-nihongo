import { test, expect, record } from '../../observe'
test('E 两个标签页交错修改和还原，模型地址改变不得复用旧密钥', async ({ page, context }) => {
  const other = await context.newPage()
  const clicks = new Array<boolean>()
  await context.route('https://new-endpoint.invalid/**', async (route) => {
    const req = route.request()
    if (req.method() === 'POST') clicks.push(!!req.headers()['authorization'])
    await route.fulfill({ json: { choices: [{ message: { content: 'OK' } }] } })
  })
  const button = (s: string) => page.getByRole('button', { name: s, exact: true }).first()
  await page.goto('/#lesson/1/1')
  await other.goto('/#lesson/95/3')
  await page.locator('.jp-input textarea').fill('わたしはりんです')
  await other.locator('.reading [data-word]').first().waitFor()
  await other.getByRole('button', { name: '注音开' }).click()
  await expect(page.getByRole('main')).toBeVisible()
  await button('设置').click()
  await page.getByLabel('Base URL').fill('https://old-endpoint.invalid/v1')
  await page.getByLabel('日常模型 Model').fill('unit-test')
  await page.getByLabel('API Key').fill('dummy-only')
  await button('保存设置').click()
  await expect(page.locator('dialog')).toContainText('已保存到此浏览器')
  await page.getByLabel('Base URL').fill('https://new-endpoint.invalid/v1')
  await button('测试连接').click()
  await expect(page.locator('dialog')).toContainText('连接成功')
  expect(clicks).toEqual([false])
  await button('关闭').click()
  await other.reload()
  await expect(other.getByRole('button', { name: '注音关' })).toBeVisible()
  await page.reload()
  await expect(page.locator('.jp-input textarea')).toHaveValue('わたしはりんです')
  await record(page, 'E8-tab-sync', { authorizationSentToNewEndpoint: clicks[0], other: other.url() })
  await other.close()
})

test('E 交卷遇写锁暂挂，不展示未保存的成绩，刷新后从写前日志恢复唯一答卷', async ({ page }) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).first().click()
  await page.goto('/#exam/boss7')
  await click('自由练习')
  await page.locator('.answer-grid button').first().click()
  await click('交卷')
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        void navigator.locks.request('hiyori.v1', () => new Promise<void>(() => resolve()))
      }),
  )
  await click('确认交卷')
  await expect(page.getByText('正在保存本次答卷…')).toBeVisible()
  await expect(page.getByTestId('score')).toHaveCount(0)
  const pending = await page.evaluate(
    () => Object.keys(localStorage).filter((k) => k.startsWith('hiyori.v1.pending.')).length,
  )
  expect(pending).toBeGreaterThan(0)
  await page.reload()
  await expect(page.getByTestId('score')).toBeVisible()
  const scores = await page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!).scores)
  expect(scores).toHaveLength(1)
  expect(scores[0].sitting.answers[0]).not.toBe(-1)
  await record(page, 'E8-reload-submission', {
    pending,
    scores: scores.length,
    first: scores[0].sitting.answers[0],
  })
})
test('E 设置和恢复遇配额错误要保留原档，允许无损重试', async ({ page }) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).first().click()
  const failOnce = () =>
    page.evaluate(() => {
      const original = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === 'hiyori.v1') {
          Storage.prototype.setItem = original
          throw new DOMException('fixture quota', 'QuotaExceededError')
        }
        return original.call(this, key, value)
      }
    })
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!).name)
  await page.goto('/')
  await click('设置')
  await page.getByLabel('旅行者昵称').fill('梅林')
  await click('保存设置')
  await expect(page.locator('dialog')).toContainText('已保存到此浏览器')
  await click('关闭')
  await click('备份与恢复')
  const download = page.waitForEvent('download')
  await click('导出完整 JSON')
  const source = await (await download).path()
  await click('关闭')
  await click('设置')
  await page.getByLabel('旅行者昵称').fill('松风')
  await failOnce()
  await click('保存设置')
  await expect(page.locator('dialog')).toContainText('输入的设置已保留')
  expect(await saved()).toEqual('梅林')
  await expect(page.getByLabel('旅行者昵称')).toHaveValue('松风')
  await click('保存设置')
  await expect(page.locator('dialog')).toContainText('已保存到此浏览器')
  expect(await saved()).toEqual('松风')
  await click('关闭')
  await click('备份与恢复')
  await page.locator('input[type=file]').setInputFiles(source)
  await expect(page.getByText(/已验证，确认用这份存档/)).toBeVisible()
  await failOnce()
  await click('确认恢复')
  await expect(page.locator('dialog')).toContainText('恢复未能写入')
  expect(await saved()).toEqual('松风')
  await record(page, 'E8-quota-safe', { retained: await saved() })
  await click('确认恢复')
  await expect(page.locator('dialog')).toHaveCount(0)
  expect(await saved()).toEqual('梅林')
  await page.reload()
  await click('设置')
  await expect(page.getByLabel('旅行者昵称')).toHaveValue('梅林')
})
