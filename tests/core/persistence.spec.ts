import { quietMedia } from '../../scripts/quiet-media.mjs'
import { test, expect, record, artifact } from '../observe'
import { chromium, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { type Profile } from '../../src/lib/profile'

const mobile = process.env.HIYORI_MOBILE === '1'
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
if (mobile) test.use(phone)

async function readState(page: Page): Promise<Profile> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
}
function publicRecord({ vault, revision, ...rest }: Profile) {
  return { ...rest, hasKey: !!vault }
}
const pass = 'classroom-recovery-2026'
const masked = 'test-only.local.key'
async function downloadFrom(page: Page) {
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出完整 JSON' }).click()
  return readFileSync(await (await dl).path(), 'utf8')
}
async function upload(page: Page, content: string) {
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'journey.json', mimeType: 'application/json', buffer: Buffer.from(content) })
}
test('从界面建立存档，刷新、关闭浏览器、跨配置迁移，损坏备份无副作用', async ({ baseURL }, info) => {
  test.setTimeout(165000)
  const dir = info.outputPath('test-profile')
  const failures: string[] = []
  async function launch() {
    const ctx = await chromium.launchPersistentContext(dir, {
      headless: true,
      baseURL,
      ...(mobile ? phone : { viewport: { width: 1320, height: 960 } }),
    })
    await quietMedia(ctx)
    const pg = ctx.pages()[0]
    pg.on('pageerror', (e) => failures.push(e.message))
    pg.on('response', (r) => {
      if (r.status() === 404) failures.push(r.url())
    })
    await pg.goto('/')
    await pg.getByRole('main', { name: '旅行手帐' }).waitFor()
    return ctx
  }
  let ctx = await launch()
  let p = ctx.pages()[0]
  const button = (name: string) => p.getByRole('button', { name, exact: true }).first()
  const openSettings = async () => {
    if (mobile) {
      await button('个人菜单').click()
      await button('设置与 AI').click()
    } else await button('设置').click()
    await button('连接个人模型').click()
  }
  const go = async (path: string) => {
    await p.goto('/#' + path)
  }
  const input = (name: string) => p.getByLabel(name, { exact: false }).first()
  let snapshot: Profile
  let file = ''
  try {
    await button('更多').click()
    await p.locator('[aria-controls="tools-study"]').click()
    await p.locator('#tools-study').getByText('五十音', { exact: true }).click()
    await button('测测记忆').click()
    await p.locator('.kana-choices').getByRole('button', { name: 'あ', exact: true }).click()
    await button('去第 01 站').click()
    await button('加入生词本').first().click()
    await button('收藏语法').click()
    await p.locator('.lesson-practice > summary').click()
    await button('学完词句，练听写').click()
    await p.locator('.jp-input textarea').fill('私は林ではありません')
    await button('提交听写').click()
    await expect(p.getByText('匹配度', { exact: false })).toBeVisible()
    await p.locator('.jp-input textarea').fill('わたしはりんです')
    await button('提交听写').click()
    await p.locator('.lesson-practice > summary').click()
    await p.locator('.lesson-menu').getByText('写作', { exact: true }).click()
    await button('作文').click()
    await p.locator('.jp-input textarea').fill('长文草稿「第一次见面」🙂。初めまして。')
    if (mobile) {
      await button('更多').click()
      await p.locator('[aria-controls="tools-notebook"]').click()
      await p.getByRole('button', { name: /旅途笔记/ }).click()
    } else await button('记笔记').click()
    await p.getByPlaceholder('写下例句、辨析或疑问…').fill('笔记“留学生” <b>纯文本</b>')
    await button('保存笔记').click()
    await button('关闭').click()
    await go('review')
    await p.getByRole('button', { name: /开始复习/ }).click()
    await button('显示答案').click()
    await p.locator('.rating button').nth(2).click()
    await go('exam/N4')
    await button('自由练习').click()
    await p.locator('.answer-grid button').nth(2).click()
    await button('标记').click()
    await openSettings()
    await input('旅行者昵称').fill('风铃')
    await input('服务地址').fill('https://example.test/v1')
    await input('服务密钥').fill(masked)
    await input('日常模型').fill('test-conversation')
    await input('批改模型').fill('test-editor')
    await input('回复多样性').press('ArrowRight')
    await input('边生成边显示').uncheck()
    await button('保存设置').click()
    await expect(p.getByText(/已保存到此浏览器/)).toBeVisible()
    await button('关闭').click()
    snapshot = await readState(p)
    expect(snapshot.kanaLog.あ).toContain('认读')
    expect(snapshot.steps[1]).toEqual(expect.arrayContaining(['新知', '听力']))
    expect(Object.keys(snapshot.items)).toHaveLength(3)
    expect(Object.values(snapshot.mistakes)).toHaveLength(1)
    expect(Object.values(snapshot.cards).some((c) => c.memory.reps > 0)).toBeTruthy()
    expect(snapshot.settings.stream).toBe(false)
    expect(JSON.stringify(snapshot)).not.toContain(masked)
    await p.reload()
    await expect(p.locator('.exam-sheet')).toBeVisible()
    expect(await readState(p)).toEqual(snapshot)
    await button('备份与恢复').click()
    await input('备份口令').fill(pass)
    file = await downloadFrom(p)
    expect(file).not.toContain(masked)
    expect(file).not.toContain('风铃')
  } finally {
    await ctx.close()
  }
  ctx = await launch()
  p = ctx.pages()[0]
  try {
    expect(await readState(p)).toEqual(snapshot)
    await button('备份与恢复').click()
    await input('备份口令').fill(pass)
    expect((await downloadFrom(p)).length).toBeGreaterThan(200)
  } finally {
    await ctx.close()
  }
  const b = await chromium.launch()
  p = await b.newPage({ baseURL, ...(mobile ? phone : {}) })
  await quietMedia(p)
  try {
    await p.goto('/')
    await button('备份与恢复').click()
    await input('备份口令').fill('wrong-pass')
    await upload(p, file)
    await expect(p.getByText(/口令不符/)).toBeVisible()
    expect(await readState(p)).toEqual({})
    await input('备份口令').fill(pass)
    await upload(p, file)
    await button('确认恢复').click()
    await expect(p.getByText('已恢复进度与设置', { exact: true })).toBeVisible()
    expect(publicRecord(await readState(p))).toEqual(publicRecord(snapshot))
    await p.reload()
    // A re-encrypted key must work after a full migration, not merely exist.
    let verifiedKey = false
    await p.route('**/__hiyori/chat', async (route) => {
      const req = route.request()
      if (req.method() === 'POST') {
        const body = req.postDataJSON()
        verifiedKey =
          req.headers()['authorization'] === 'Bearer ' + masked &&
          req.headers()['x-hiyori-endpoint'] === 'https://example.test/v1/chat/completions' &&
          body.model === snapshot.settings.model &&
          body.stream === snapshot.settings.stream &&
          body.temperature === snapshot.settings.temp
      }
      await route.fulfill({ json: { choices: [{ message: { content: 'OK' } }] } })
    })
    await openSettings()
    await button('测试连接').click()
    await expect(p.locator('dialog')).toContainText('连接成功')
    expect(verifiedKey).toBe(true)
    await button('关闭').click()
    await button('备份与恢复').click()
    await input('备份口令').fill(pass)
    const exported = await downloadFrom(p)
    const before = await readState(p)
    await upload(p, exported.slice(0, -7))
    await expect(p.getByText(/文件损坏或版本/)).toBeVisible()
    expect(await readState(p)).toEqual(before)
    await upload(p, exported.replace(/"cipher": "./, '"cipher": "!'))
    await expect(p.getByText(/文件损坏或版本/)).toBeVisible()
    expect(await readState(p)).toEqual(before)
    await record(p, 'core-restored-safe', { errors: failures })
    expect(failures).toEqual([])
    writeFileSync(
      artifact('core-migration.json'),
      JSON.stringify(
        {
          profileKeys: Object.keys(publicRecord(snapshot)),
          credentialAndParametersVerifiedOnInterceptedRequest: verifiedKey,
          exam: before.attempts.N4.answers[0],
          wordAndNotes: Object.keys(before.items).length,
          cards: Object.keys(before.cards).length,
          graded: Object.values(before.cards).filter((c) => c.memory.reps).length,
          kana: before.kanaLog,
          lesson: before.steps,
          mistakes: Object.keys(before.mistakes).length,
          verified: [
            'reload',
            'browser relaunch',
            'fresh context restore',
            'wrong password',
            'truncation',
            'cipher damage',
            're-export',
          ],
        },
        null,
        2,
      ),
    )
  } finally {
    await b.close()
  }
})
test('手动保存全部课件后关闭标签重开，断网可用范读、词典、语法、错题与复习', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await page.getByRole('button', { name: '更多', exact: true }).click()
  await page.getByRole('button', { name: /离线课件/ }).click()
  await page.getByLabel('下载范围').selectOption('-1')
  await page.getByRole('button', { name: '下载全部课件' }).click()
  await expect(page.getByRole('button', { name: '全部课件已存好' })).toBeDisabled({ timeout: 35000 })
  await page.close()
  await context.setOffline(true)
  const p = await context.newPage()
  await p.goto('/#lesson/95/3')
  await p.locator('.parsed').waitFor()
  await p.evaluate(() => {
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener(
        'playing',
        () => {
          document.body.dataset.played = this.currentSrc
        },
        { once: true },
      )
      return play.call(this)
    }
  })
  await p.getByRole('button', { name: '听全文' }).click()
  await expect(p.locator('body')).toHaveAttribute('data-played', /^blob:/)
  await expect(p.locator('.sound.active')).toHaveCount(1)
  await p.locator('.reading [data-word]').first().click()
  await expect(p.getByRole('dialog')).toBeVisible()
  await p.getByRole('button', { name: '关闭', exact: true }).click()
  await p.getByRole('button', { name: '更多', exact: true }).first().click()
  await p.locator('[aria-controls="tools-study"]').click()
  await p.getByRole('button', { name: /语法手册/ }).click()
  await p.getByLabel('语法级别').selectOption('N1')
  await expect(p.getByText('15 条', { exact: true })).toBeVisible()
  await p.reload()
  await p.getByRole('button', { name: '复习', exact: true }).first().click()
  await p.getByRole('button', { name: '全部复习卡', exact: true }).click()
  await p.getByRole('button', { name: /^添加第 \d{2,3} 站词卡（\d+ 张）$/ }).click()
  await p.getByRole('button', { name: /开始复习/ }).click()
  await p.getByRole('button', { name: '显示答案' }).click()
  await p.locator('.rating button').nth(0).click()
  await p
    .getByRole('button', { name: /错题本/ })
    .first()
    .click()
  await expect(p.getByText(/没有待订正/)).toBeVisible()
  await record(p, 'core-offline', { online: await p.evaluate(() => navigator.onLine) })
  await context.setOffline(false)
})
