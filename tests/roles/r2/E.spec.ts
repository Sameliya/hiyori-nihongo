import { test, expect, record } from '../../observe'
test('E 瞬时空间不足不能清空此前已保存的笔记草稿', async ({ page }) => {
  await page.goto('/#lesson/1/0')
  await page.getByRole('button', { name: '随手笔记' }).click()
  const memo = page.getByPlaceholder('写下例句、辨析或疑问…')
  const content = '这是保存前的独立草稿。'
  await memo.fill(content)
  // One rejected local write simulates disk pressure. The rest of storage keeps working.
  await page.evaluate(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) {
      if (k === 'hiyori.v1') {
        Storage.prototype.setItem = set
        throw new DOMException('local fixture quota', 'QuotaExceededError')
      }
      return set.call(this, k, v)
    }
  })
  await page.getByRole('button', { name: '保存笔记' }).click()
  const immediate = await memo.inputValue()
  await record(page, 'E2-quota', { immediate })
  expect.soft(immediate).toBe(content)
  await page.reload()
  await page.getByRole('button', { name: '随手笔记' }).click()
  expect.soft(await memo.inputValue()).toBe(content)
})
