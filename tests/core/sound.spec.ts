import { readFileSync } from 'node:fs'
import type { Browser, Page } from '@playwright/test'
import { fresh } from '../../src/lib/profile'
import { backup } from '../../src/lib/storage'
import { quietStart, type SoundPreferences } from '../../src/sound/schema'
import { expect, test } from '../observe'
import { quiet, quietMedia } from '../../scripts/quiet-media.mjs'
const meta = JSON.parse(readFileSync('public/sound/index.json', 'utf8'))
test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 568 }, screenshot: 'off' })

const profileSound = (page: Page) =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem('hiyori.v1') || '{}').sound as SoundPreferences | undefined,
  )
const logOf = (page: Page) => page.evaluate(() => Reflect.get(window, '__hiyoriMixLog') as string[])
async function assertSilentMixer(page: Page) {
  expect(
    await page.evaluate(
      () =>
        window.AudioContext?.name === 'InertMixer' &&
        Reflect.get(window, '__hiyoriTestMedia') === 'simulated',
    ),
  ).toBe(true)
}
async function silentContext(browser: Browser, baseURL: string | undefined) {
  const ctx = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    locale: 'zh-CN',
  })
  await quietMedia(ctx, { silentMixer: true })
  return ctx
}
async function sounds(page: Page, mode = '关闭', foley = false) {
  await page.getByRole('button', { name: '个人菜单', exact: true }).tap()
  await page.getByRole('button', { name: '设置与 AI', exact: true }).tap()
  const box = page.locator('details.travel-sounds')
  await box.locator('summary').tap()
  const other = box.getByRole('button', { name: mode, exact: true })
  await expect(other).toHaveAttribute('aria-pressed', 'true')
  await expect(box.getByRole('checkbox').first()).toBeChecked({ checked: foley })
  await expect(page.locator('.quick-mute')).toHaveCount(mode === '关闭' && !foley ? 0 : 1)
  return box
}

test('初次进站、开设置和选择保持安静后重开都不预取旅途音乐', async ({ page }) => {
  test.skip(!quiet, 'No native media permitted in this scenario')
  const requests: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/voice/sound-')) requests.push(r.url())
  })
  await page.goto('/')
  await expect(page.locator('.journal-action')).toBeVisible()
  expect(await page.evaluate(() => typeof window.AudioContext)).toBe('undefined')
  const box = await sounds(page)
  await expect(box.getByRole('slider')).toHaveValue('38')
  await page.locator('dialog button[aria-label=关闭]').tap()
  await page.goto('/#adventure/1')
  const choice = page.locator('.first-sound-choice')
  await expect(choice).toBeVisible()
  await choice.getByRole('button', { name: '保持安静' }).tap()
  await expect(choice).toHaveCount(0)
  await expect.poll(() => profileSound(page)).toEqual({ ...quietStart, chosen: true })
  await page.reload()
  await expect(page.locator('.scene-step')).toBeVisible()
  await expect(choice).toHaveCount(0)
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
  await view.getByRole('button', { name: /下载旅途声音/ }).tap()
  await expect(view.getByRole('button', { name: /旅途声音已下载/ })).toBeDisabled({ timeout: 20000 })
  expect(requests.size).toEqual(8)
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  try {
    await page.reload()
    const offline = await sounds(page)
    await expect(offline.getByRole('button', { name: /旅途声音已下载/ })).toBeDisabled()
    expect(await offline.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
    expect(probes).toBe(0)
  } finally {
    await context.setOffline(false)
  }
})

test('手机静音指令切换地点、进入听力、快速关闭，刷新保留选择但要重新确认', async ({
  browser,
  baseURL,
}) => {
  test.skip(!quiet, 'Only inert media allowed')
  const ctx = await silentContext(browser, baseURL)
  try {
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const log = () => page.evaluate(() => Reflect.get(window, '__hiyoriMixLog') as string[])
    const started = async (key: string) =>
      expect.poll(async () => (await log()).includes('start:' + meta[key].bytes)).toBe(true)
    await page.goto('/')
    await assertSilentMixer(page)
    const view = await sounds(page)
    expect(await log()).toEqual([])
    await view.getByRole('button', { name: '沿途环境音' }).tap()
    await started('hakata')
    await view.getByRole('checkbox').first().check()
    await view.getByRole('slider').press('ArrowRight')
    await expect
      .poll(() => profileSound(page))
      .toEqual({
        mode: 'place',
        level: 0.39,
        foley: true,
        touch: false,
        chosen: true,
      })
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
    await expect
      .poll(() => profileSound(page))
      .toEqual({
        mode: 'off',
        level: 0.39,
        foley: false,
        touch: false,
        chosen: true,
      })
    const before = await log()
    await page.goto('/#journal/1')
    await expect(page.locator('.journal-action')).toBeVisible()
    expect(await log()).toEqual(before)
    const reenable = await sounds(page)
    await reenable.getByRole('button', { name: '手帐配乐' }).tap()
    await started('postcard')
    await expect.poll(async () => (await profileSound(page))?.mode).toBe('score')
    await page.reload()
    await assertSilentMixer(page)
    const loaded = await sounds(page, '手帐配乐')
    await expect(loaded.getByRole('slider')).toHaveValue('39')
    expect(await log()).toEqual([])
    await page.locator('dialog button[aria-label=关闭]').tap()
    await page.goto('/#journal/8')
    await expect(page.locator('.journal-action')).toBeVisible()
    const restore = page.getByRole('button', { name: '恢复旅途声音', exact: true })
    await restore.dispatchEvent('click')
    expect(await log()).toEqual([])
    await restore.tap()
    await started('postcard')
    await mute.tap()
    await expect.poll(async () => (await profileSound(page))?.mode).toBe('off')
    await page.reload()
    await expect(page.locator('.journal-action')).toBeVisible()
    await expect(page.locator('.quick-mute')).toHaveCount(0)
    expect(await log()).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await ctx.close()
  }
})

test('导入内含声音偏好的备份后，只恢复选择，不自动授权当前页或其他标签', async ({ browser, baseURL }) => {
  test.skip(!quiet, 'Only inert media allowed')
  const ctx = await silentContext(browser, baseURL)
  try {
    const page = await ctx.newPage()
    await page.goto('/#adventure/1')
    await assertSilentMixer(page)
    const choice = page.locator('.first-sound-choice')
    await choice.getByRole('button', { name: '沿途环境音' }).tap()
    await expect.poll(async () => (await logOf(page)).includes('start:' + meta.hakata.bytes)).toBe(true)
    await expect.poll(async () => (await profileSound(page))?.mode).toBe('place')
    await expect(choice).toHaveCount(0)
    const other = await ctx.newPage()
    await other.goto('/#adventure/1')
    await assertSilentMixer(other)
    await expect(other.locator('.scene-step')).toBeVisible()
    await expect(other.locator('.quick-mute')).toHaveAttribute('aria-label', '恢复旅途声音')
    expect(await logOf(other)).toEqual([])
    await page.bringToFront()
    const sound: SoundPreferences = { mode: 'score', level: 0.24, foley: true, touch: true, chosen: true }
    const bytes = await backup({ ...fresh(), sound }, '')
    await page.getByRole('button', { name: '备份与恢复', exact: true }).tap()
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'journey.json', mimeType: 'application/json', buffer: Buffer.from(bytes) })
    await page.getByRole('button', { name: '确认恢复', exact: true }).tap()
    await expect.poll(() => profileSound(page)).toEqual(sound)
    await expect(page.locator('.quick-mute')).toHaveAttribute('aria-label', '恢复旅途声音')
    await expect.poll(async () => (await logOf(page)).at(-1)).toBe('close')
    const saved = await sounds(page, '手帐配乐', true)
    await expect(saved.getByRole('slider')).toHaveValue('24')
    if (await saved.getByRole('checkbox', { name: '答题时轻振' }).count()) {
      await expect(saved.getByRole('checkbox', { name: '答题时轻振' })).toBeChecked()
    }
    expect((await logOf(page)).filter((v) => v === 'open')).toHaveLength(1)
    expect(await logOf(other)).toEqual([])
    await saved.getByRole('button', { name: '恢复旅途声音', exact: true }).tap()
    await expect.poll(async () => (await logOf(page)).includes('start:' + meta.postcard.bytes)).toBe(true)
    await page.locator('dialog button[aria-label=关闭]').tap()
    await page.goto('/#adventure/1')
    await expect(page.locator('.scene-step')).toBeVisible()
    await expect(choice).toHaveCount(0)
    await page.getByRole('button', { name: '关闭旅途声音' }).tap()
    await other.bringToFront()
    await expect(other.locator('.quick-mute')).toHaveCount(0)
    expect(await logOf(other)).toEqual([])
  } finally {
    await ctx.close()
  }
})
