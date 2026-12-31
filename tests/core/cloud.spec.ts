import type { Page } from '@playwright/test'
import { expect, test } from '../observe'
import { liveService } from '../live-service.mjs'
import { quietMedia } from '../../scripts/quiet-media.mjs'
import type { Profile } from '../../src/lib/profile'
import { slotCount } from '../../src/services/replica'

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 320, height: 568 },
  screenshot: 'off',
  trace: 'off',
})
const label = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function touch(page: Page, ...names: string[]) {
  for (const name of names) await label(page, name).tap()
}
const panel = (page: Page) => page.locator('.cloud-book')
const saved = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') ?? '{}'))
async function account(page: Page) {
  await touch(page, '个人菜单')
  await page.getByRole('banner').getByRole('button', { name: '备份与恢复', exact: true }).tap()
  await expect(panel(page)).toBeVisible()
}
async function create(page: Page) {
  await touch(page, '创建云存档')
  const code = await page.getByLabel('恢复码', { exact: true }).inputValue()
  await expect(label(page, '创建并登录')).toBeDisabled()
  await expect.poll(() => panel(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await page.getByLabel('我已单独保存恢复码').check()
  await touch(page, '创建并登录')
  await expect(label(page, '核对并同步')).toBeEnabled()
  return code
}
async function note(page: Page, text: string) {
  const extra = label(page, '本页笔记与词汇')
  await expect(extra).toBeVisible()
  if ((await extra.getAttribute('aria-expanded')) === 'false') await extra.tap()
  await touch(page, '笔记')
  await page.getByPlaceholder('写下例句、辨析或疑问…').fill(text)
  await expect.poll(async () => (await saved(page)).drafts?.['note:1']).toBe(text)
  await touch(page, '关闭')
}

test('双机同步 · 主动开启、增量写入、跨端冲突、回滚和删除账号', async ({ browser, page, baseURL }) => {
  test.setTimeout(90000)
  const writes: number[] = []
  let secretsExposed = false
  const server = await liveService(baseURL!, (req, status) => {
    if (req.path === 'save' && req.method === 'PUT' && status === 200) {
      const data = req.body as { parts: unknown[] }
      writes.push(data.parts.length)
      if (/海边|山中|HY1\.|note:1|drafts|conversations|vault|\btoken\b/.test(JSON.stringify(data)))
        secretsExposed = true
    }
  })
  const second = await browser.newContext({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    locale: 'zh-CN',
  })
  try {
    await quietMedia(second)
    const other = await second.newPage()
    await page.goto(server.url + '/#journal/1')
    await expect(page.locator('.status-dot.ready')).toBeVisible()
    await note(page, '海边的纸条')
    await account(page)
    const code = await create(page)
    expect(writes).toEqual([])
    await touch(page, '核对并同步')
    await expect(panel(page)).toContainText('（v1）')
    expect(writes).toEqual([slotCount])
    await page.reload()
    await account(page)
    await expect(panel(page)).toContainText('（v1）')
    await other.goto(server.url + '/#journal/1')
    await account(other)
    await touch(other, '用恢复码登录')
    await other.getByLabel('恢复码', { exact: true }).fill(code)
    await touch(other, '在本机登录', '核对并同步')
    await expect(panel(other)).toContainText('选择保留的进度')
    expect((await saved(other)).drafts?.['note:1']).toBeUndefined()
    await touch(other, '保留云端版本', '确认替换本机进度')
    await expect.poll(async () => (await saved(other)).drafts?.['note:1']).toBe('海边的纸条')
    expect(writes).toHaveLength(1)
    await touch(other, '关闭')
    await note(other, '山中的纸条')
    await touch(page, '关闭')
    await note(page, '海边的来信')
    await account(page)
    await touch(page, '核对并同步')
    await expect(panel(page)).toContainText('（v2）')
    expect(writes).toEqual([slotCount, 1])
    await account(other)
    await touch(other, '核对并同步')
    await expect(panel(other)).toContainText('本机和云端都改过练习草稿')
    await touch(other, '保留本机版本', '取消')
    expect(writes).toHaveLength(2)
    await touch(other, '保留云端版本', '确认替换本机进度')
    await expect.poll(async () => (await saved(other)).drafts['note:1']).toBe('海边的来信')
    await other.getByRole('button', { name: /找回替换前的副本/ }).tap()
    await touch(other, '确认找回副本')
    await expect.poll(async () => (await saved(other)).drafts['note:1']).toBe('山中的纸条')
    await touch(other, '退出账号', '确认退出')
    await expect(panel(other)).toContainText('已退出')
    await touch(page, '删除云端账号')
    await page.getByLabel('恢复码', { exact: true }).fill(code)
    await touch(page, '确认删除云端账号')
    await expect(panel(page)).toContainText('已删除')
    expect((await saved(page)).drafts['note:1']).toBe('海边的来信')
    for (const name of ['accounts', 'sessions', 'parts', 'devices', 'pilot_records'])
      expect(server.db.prepare('SELECT count(*) AS n FROM ' + name).get()?.n).toBe(0)
    expect(secretsExposed).toBe(false)
  } finally {
    await second.close()
    await server.close()
  }
})
test('自动同步 · 断网只留本机、重新联网后补齐，关掉以后不再自动写入', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(60000)
  let writes = 0
  const server = await liveService(baseURL!, (req, status) => {
    if (req.path === 'save' && status === 200) writes++
  })
  try {
    await page.goto(server.url + '/#journal/1')
    await expect(page.locator('.status-dot.ready')).toBeVisible()
    await account(page)
    await create(page)
    const toggle = panel(page).getByRole('checkbox')
    await toggle.tap()
    await expect(toggle).toBeChecked()
    await expect.poll(() => writes, { timeout: 12000 }).toBe(1)
    await expect(panel(page)).toContainText('（v1）')
    await touch(page, '关闭')
    await context.setOffline(true)
    await note(page, '只在车上改过的进度')
    await page.reload()
    await account(page)
    await expect(toggle).toBeChecked()
    expect(writes).toBe(1)
    await context.setOffline(false)
    await expect.poll(() => writes, { timeout: 15000 }).toBe(2)
    await expect(panel(page)).toContainText('（v2）')
    await toggle.tap()
    await expect(toggle).not.toBeChecked()
    await touch(page, '关闭')
    await note(page, '留在本机')
    await page.reload()
    await account(page)
    await expect(toggle).not.toBeChecked()
    await expect(panel(page)).toContainText('（v2）')
    expect(writes).toBe(2)
  } finally {
    await context.setOffline(false)
    await server.close()
  }
})

test('关闭自动同步与手动导入在另一页同样生效，导入的进度不会推回原账号', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(45000)
  const server = await liveService(baseURL!)
  try {
    await page.goto(server.url + '/#journal/1')
    await note(page, '这是第一本手帐')
    await account(page)
    await create(page)
    await touch(page, '核对并同步')
    await expect(panel(page)).toContainText('（v1）')
    const toggle = panel(page).getByRole('checkbox')
    await toggle.tap()
    await expect(toggle).toBeChecked()
    const tab = await context.newPage()
    await tab.goto(server.url + '/#journal/1')
    await account(tab)
    const peer = panel(tab).getByRole('checkbox')
    await expect(peer).toBeChecked()
    await toggle.tap()
    await expect(peer).not.toBeChecked()
    await peer.tap()
    await expect(toggle).toBeChecked()
    const { fresh } = await import('../../src/lib/profile')
    const { backup } = await import('../../src/lib/storage')
    const p = fresh()
    p.name = '第二位旅行者'
    p.day = 9
    const data = await backup(p, '')
    await page
      .getByLabel('导入 JSON', { exact: true })
      .setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(data) })
    await expect(page.getByText(/恢复前会暂停这台设备/)).toBeVisible()
    await touch(page, '确认恢复')
    await expect(page).toHaveURL(/#map\/9$/)
    await expect(peer).not.toBeChecked()
    await expect.poll(async () => (await saved(tab)).name).toBe(p.name)
    await touch(tab, '核对并同步')
    await expect(panel(tab)).toContainText('选择保留的进度')
    expect(server.db.prepare('SELECT version FROM accounts').get()?.version).toBe(1)
    expect((await saved(page)).name).toBe(p.name)
    await tab.close()
  } finally {
    await server.close()
  }
})

test('同步在途编辑和重新排队，不需要切走页面或追加一次输入', async ({ page, baseURL }) => {
  test.setTimeout(50000)
  let puts = 0
  let release = () => {}
  const hold = new Promise<void>((ok) => {
    release = ok
  })
  const server = await liveService(baseURL!, async (req, status) => {
    if (req.path === 'save' && status === 200 && ++puts === 2) await hold
  })
  try {
    await page.goto(server.url + '/#journal/1')
    await note(page, '第一份')
    await account(page)
    await create(page)
    await panel(page).getByRole('checkbox').tap()
    await expect(panel(page)).toContainText('（v1）', { timeout: 12000 })
    await touch(page, '关闭')
    await note(page, '第二份')
    await expect.poll(() => puts, { timeout: 12000 }).toBe(2)
    await note(page, '保存期间的第三份')
    // Keep the response pending past the normal debounce window.
    await page.waitForTimeout(3300)
    release()
    await expect.poll(() => puts, { timeout: 22000 }).toBe(3)
    expect((await saved(page)).drafts['note:1']).toBe('保存期间的第三份')
    await account(page)
    await expect(panel(page)).toContainText('（v3）')
  } finally {
    release()
    await server.close()
  }
})

test('托管写作仅在明确点击时发送已遮掩的预览，改稿后撤下旧反馈，不自动记分', async ({
  page,
  baseURL,
}) => {
  const bodies: unknown[] = []
  const coach = {
    enabled: true,
    handle: async ({ body }: { body: unknown }) => {
      bodies.push(body)
      return {
        status: 200,
        body: {
          summary: '话题助词需要改一处。',
          edits: [{ area: '助词', from: '私わ', to: '私は', why: '提示话题时写は，读作わ。' }],
          practice: '换成身边的人，怎样介绍他的职业？',
        },
      }
    },
  }
  const server = await liveService(baseURL!, undefined, { coach })
  try {
    await page.goto(server.url + '/#lesson/1/4')
    await page.locator('.writing-tabs').getByRole('button', { name: '造句' }).tap()
    await touch(page, '登录后使用在线批改')
    await create(page)
    await touch(page, '关闭')
    const field = page.getByLabel('用日语完成造句')
    const source = '私わ学生です。sample@example.com'
    await field.fill(source)
    await touch(page, '在线批改')
    const label = page.getByLabel('待发送的作答')
    await expect(label).toContainText('私わ学生です。')
    await expect(label).not.toContainText('sample@example.com')
    await expect(page.getByText(/已遮去部分敏感内容/)).toBeVisible()
    expect(bodies).toHaveLength(0)
    const preview = await label.innerText()
    await touch(page, '确认发送并批改')
    await expect(page.locator('.coach-edit')).toContainText('私は')
    expect(bodies).toEqual([{ day: 1, type: '造句', text: preview }])
    await touch(page, '回到原句')
    expect(
      await field.evaluate((e) => {
        const input = e as HTMLTextAreaElement
        return input.value.slice(input.selectionStart, input.selectionEnd)
      }),
    ).toBe('私わ')
    await field.fill('私は学生です。')
    await expect(page.locator('.coach-edit')).toHaveCount(0)
    const profile = await saved(page)
    expect(profile.steps[1] ?? []).not.toContain('写作')
    expect(profile.vault).toBeNull()
    expect(server.db.prepare('SELECT count(*) n FROM parts').get()?.n).toBe(0)
  } finally {
    await server.close()
  }
})

test('离线退出立即移走账号授权和同步副本，联网只补交注销回执', async ({ page, context, baseURL }) => {
  let revocations = 0
  const issues: string[] = []
  const server = await liveService(baseURL!, (req) => {
    if (req.path === 'account/revoke') {
      if (
        req.method !== 'DELETE' ||
        req.authorization ||
        Object.keys(req.body as object).join(',') !== 'receipt'
      )
        issues.push('wrong receipt')
      revocations++
    }
  })
  try {
    await page.goto(server.url + '/#journal/1')
    await account(page)
    await create(page)
    await touch(page, '核对并同步')
    await expect(panel(page)).toContainText('（v1）')
    await context.setOffline(true)
    await touch(page, '退出账号', '确认退出')
    await expect(panel(page)).toContainText('本机已退出')
    await page.reload()
    await account(page)
    await expect(label(page, '用恢复码登录')).toBeVisible()
    expect(revocations).toBe(0)
    expect(server.db.prepare('SELECT COUNT(*) n FROM sessions').get()?.n).toBe(1)
    await context.setOffline(false)
    await expect.poll(() => revocations).toBe(1)
    expect(server.db.prepare('SELECT COUNT(*) n FROM sessions').get()?.n).toBe(0)
    expect(server.db.prepare('SELECT COUNT(*) n FROM revocations').get()?.n).toBe(0)
    expect(server.db.prepare('SELECT COUNT(*) n FROM accounts').get()?.n).toBe(1)
    expect(issues).toEqual([])
  } finally {
    await context.setOffline(false)
    await server.close()
  }
})

test('旧版云存档 · 手机订正后打开另一台手机，既能查到订正也能继续练习', async ({
  page,
  browser,
  baseURL,
}) => {
  const { newCode, keysFromCode, encryptChanges } = await import('../../src/services/crypt')
  const { fresh } = await import('../../src/lib/profile')
  const { share } = await import('../../src/services/replica')
  const writes: number[][] = []
  const server = await liveService(baseURL!, (req, status) => {
    if (req.method === 'PUT' && req.path === 'save' && status === 200) {
      writes.push((req.body as { parts: { slot: number }[] }).parts.map((d) => d.slot))
    }
  })
  const second = await browser.newContext({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    locale: 'zh-CN',
  })
  try {
    const code = newCode()
    const { key, proof } = await keysFromCode(code)
    const headers = { Origin: server.url }
    const created = await page.request.post(server.url + '/api/account/new', { headers, data: { proof } })
    expect(created.status()).toBe(200)
    const { account: user, token } = await created.json()
    const legacy = fresh()
    legacy.drafts['quiz:3:1'] = '1'
    legacy.drafts['position:3:quiz'] = '1'
    legacy.drafts['advanced:v1:context:障壁'] = '境界'
    legacy.drafts['note:1'] = '雨天去看展'
    const parts = await encryptChanges({ account: user, key }, share(legacy))
    const response = await page.request.put(server.url + '/api/save', {
      headers: { ...headers, Authorization: 'Bearer ' + token },
      data: { version: 0, change: crypto.randomUUID(), parts },
    })
    expect(response.status()).toBe(200)
    async function restore(tab: Page, version: number) {
      await tab.goto(server.url + '/#journal/1')
      await account(tab)
      await touch(tab, '用恢复码登录')
      await tab.getByLabel('恢复码', { exact: true }).fill(code)
      await touch(tab, '在本机登录', '核对并同步')
      await expect(panel(tab)).toContainText('选择保留的进度')
      await touch(tab, '保留云端版本', '确认替换本机进度')
      await expect(panel(tab)).toContainText('（v' + version + '）')
      await expect.poll(async () => (await saved(tab)).drafts['note:1']).toBe('雨天去看展')
      await touch(tab, '关闭')
    }
    await restore(page, 1)
    await page.goto(server.url + '/#lesson/3/5')
    await touch(page, '再答一次')
    await page.locator('.answer').filter({ hasText: '誰の' }).tap()
    await expect(page.locator('.feedback.ok')).toBeVisible()
    await account(page)
    await touch(page, '核对并同步')
    await expect(panel(page)).toContainText('（v2）')
    expect(writes).toHaveLength(2)
    expect(writes[1]).toContain(2)
    expect(writes[1]).toContain(19)
    await quietMedia(second)
    const other = await second.newPage()
    await restore(other, 2)
    await other.reload()
    await expect(other.locator('.journal-title, .journal-photo').first()).toBeVisible()
    const result = await saved(other)
    expect(result.domains?.quiz?.['3:1']).toEqual({ first: null, answer: 0 })
    expect(result.domains?.supplement?.['context:障壁']).toEqual({ first: '境界' })
    expect(result.drafts['quiz:3:1']).toBeUndefined()
    expect(result.knowledge?.nodes ?? {}).toEqual({})
    expect(result.log.find((e) => e.id === 'daily:d3-1')?.correction).toBe(true)
    await other.goto(server.url + '/#lesson/3/5')
    await expect(other.locator('.feedback.ok')).toContainText('已订正　誰の')
    await touch(other, '下一项')
    await expect(other.locator('.answer')).toHaveCount(4)
  } finally {
    await second.close()
    await server.close()
  }
})
