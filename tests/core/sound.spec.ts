import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from '../observe'
import { quiet, quietMedia } from '../../scripts/quiet-media.mjs'
const meta = JSON.parse(readFileSync('public/sound/index.json', 'utf8'))
test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 568 }, screenshot: 'off' })

async function sounds(page: Page) {
  await page.getByRole('button', { name: '个人菜单', exact: true }).tap()
  await page.getByRole('button', { name: '设置与 AI', exact: true }).tap()
  const box = page.locator('.travel-sounds')
  await box.locator('summary').tap()
  const other = box.getByRole('button', { name: '关闭', exact: true })
  await expect(other).toHaveAttribute('aria-pressed', 'true')
  await expect(box.getByRole('checkbox').first()).not.toBeChecked()
  await expect(page.locator('.quick-mute')).toHaveCount(0)
  return box
}

test('初次进站、开设置和失败后的重开都安静，不预取旅途音乐', async ({ page }) => {
  test.skip(!quiet, 'No native media permitted in this scenario')
  const requests: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/voice/sound-')) requests.push(r.url())
  })
  await page.goto('/')
  await expect(page.locator('.journal-start')).toBeVisible()
  expect(await page.evaluate(() => typeof window.AudioContext)).toBe('undefined')
  const box = await sounds(page)
  await expect(box.getByRole('slider')).toHaveValue('38')
  await box.getByRole('button', { name: '沿途环境' }).tap()
  await expect(box).toContainText('暂时无法开启')
  await expect(box.getByRole('button', { name: '关闭', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('.quick-mute')).toHaveCount(0)
  await page.reload()
  await sounds(page)
  expect(requests).toHaveLength(0)
})

test('只保存八个声音文件，断网后保留下载状态，播放开关仍关着', async ({ page, context }) => {
  let probes = 0
  page.on('request', (r) => {
    if (r.method() === 'HEAD') probes++
  })
  const requests = new Set<string>()
  page.on('request', (r) => {
    if (r.url().includes('/voice/sound-')) requests.add(new URL(r.url()).pathname)
  })
  await page.goto('/')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  const view = await sounds(page)
  await view.getByRole('button', { name: /保存旅途声音/ }).tap()
  await expect(view.getByRole('button', { name: /旅途声音已存好/ })).toBeDisabled({ timeout: 20000 })
  expect(requests.size).toEqual(8)
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  try {
    await page.reload()
    const offline = await sounds(page)
    await expect(offline.getByRole('button', { name: /旅途声音已存好/ })).toBeDisabled()
    expect(await offline.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
    expect(probes).toBe(0)
  } finally {
    await context.setOffline(false)
  }
})

test('手机端只模拟声音指令，切换地点、进入听力、刷新和快速关闭', async ({ browser, baseURL }) => {
  test.skip(!quiet, 'Only inert media allowed')
  const ctx = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    locale: 'zh-CN',
  })
  try {
    await quietMedia(ctx, { silentMixer: true })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const log = () => page.evaluate(() => Reflect.get(window, '__hiyoriMixLog') as string[])
    const started = async (key: string) =>
      expect.poll(async () => (await log()).includes('start:' + meta[key].bytes)).toBe(true)
    await page.goto('/')
    const mocked = await page.evaluate(
      () =>
        window.AudioContext?.name === 'InertMixer' &&
        Reflect.get(window, '__hiyoriTestMedia') === 'simulated',
    )
    expect(mocked).toBe(true)
    const view = await sounds(page)
    expect(await log()).toEqual([])
    await view.getByRole('button', { name: '沿途环境' }).tap()
    await started('hakata')
    await view.getByRole('checkbox').first().check()
    await page.locator('dialog button[aria-label=关闭]').tap()
    const mute = page.getByRole('button', { name: '关闭旅途声音' })
    await expect(mute).toBeVisible()
    await expect(page.locator('.site-header')).toBeVisible()
    const testBar = () =>
      page.locator('.site-header').evaluate((node) => {
        const btns = Array.from(node.querySelectorAll('button')).filter((n) => n.offsetWidth > 0)
        return btns
          .filter((el) => {
            const r = el.getBoundingClientRect(),
              mid = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
            return r.x < 0 || r.right > innerWidth + 1 || !mid || !el.contains(mid)
          })
          .map((el) => el.ariaLabel)
      })
    expect(await testBar()).toEqual([])
    await page.goto('/#journal/8')
    await started('unzen')
    await expect.poll(async () => (await log()).includes('stop:' + meta.hakata.bytes)).toBe(true)
    await page.goto('/#exam/N1')
    await expect.poll(async () => (await log()).includes('stop:' + meta.unzen.bytes)).toBe(true)
    await page.goto('/#journal/8')
    await expect
      .poll(async () => (await log()).filter((e) => e === 'start:' + meta.unzen.bytes).length)
      .toBe(2)
    await mute.tap()
    await expect(mute).toHaveCount(0)
    await expect.poll(async () => (await log()).at(-1)).toBe('close')
    const before = await log()
    await page.goto('/#journal/1')
    await expect(page.locator('.journal-start')).toBeVisible()
    expect(await log()).toEqual(before)
    const reenable = await sounds(page)
    await reenable.getByRole('button', { name: '手帐配乐' }).tap()
    await started('postcard')
    await page.reload()
    await sounds(page)
    expect(await log()).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await ctx.close()
  }
})
