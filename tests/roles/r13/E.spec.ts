import { test, expect, record } from '../../observe'

test('E13 严格脚本策略下冷启动、写入和离线恢复，不发起动态编译', async ({ page, context }) => {
  await context.addInitScript(() => {
    const policy: string[] = []
    Object.assign(window, { policy })
    document.addEventListener('securitypolicyviolation', (e) => {
      policy.push([e.effectiveDirective, e.blockedURI, e.sourceFile?.split('/').pop()].join(' '))
    })
  })
  const policy = async () => page.evaluate(() => (window as unknown as { policy: string[] }).policy)
  const response = await page.goto('/#lesson/1/1')
  const header = response?.headers()['content-security-policy'] ?? ''
  expect(header).toMatch(/script-src 'self';/)
  expect(header).not.toContain('unsafe-eval')
  await page.locator('.jp-input textarea').fill('わたしはりんです。')
  await expect(page.locator('.status-dot')).toHaveClass(/ready/, { timeout: 40000 })
  const first = await policy()
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('.jp-input textarea')).toHaveValue('わたしはりんです。')
  const second = await policy()
  await record(page, 'E13-policy', {
    first,
    second,
    header,
    offline: await page.evaluate(() => !navigator.onLine),
  })
  expect(first).toEqual([])
  expect(second).toEqual([])
})
