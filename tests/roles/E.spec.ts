import { test, expect, record } from '../observe'
import type { Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first()
const modal = (page: Page) => page.getByRole('dialog')
const unit = (page: Page) => page.getByRole('main')
async function selectEssay(page: Page) {
  await page.goto('/#lesson/95/4')
  await unit(page).getByRole('button', { name: /作文/ }).first().click()
  return unit(page).getByRole('textbox').first()
}
async function onlineReady(page: Page) {
  await expect(page.getByText(/离线资源已就绪/).first()).toBeVisible({ timeout: 35000 })
}

test('E1 带稿精批中修改作答，进入接口设置并返回', async ({ page }) => {
  const original = '第一稿。現時点で資料はありません。'
  const updated = '第二稿。十一秒間の沈黙に意味を与えるのは、聞き手の解釈にすぎません。'
  const entry = await selectEssay(page)
  await entry.fill(original)
  await button(page, 'AI 精批').click()
  const prompt = modal(page).getByRole('textbox').first()
  await expect(prompt).toHaveValue(new RegExp('第一稿'))
  await prompt.fill(updated)
  await record(page, 'E-1a-before-config', { prompt: await prompt.inputValue() })
  await button(page, '配置 API').click()
  await expect(page.getByLabel('Base URL')).toBeVisible()
  await button(page, '关闭').click()
  await expect(prompt).toBeVisible()
  const restored = await prompt.inputValue()
  await record(page, 'E-1b-after-config', { original, updated, restored })
  expect.soft(restored, 'E-1 进入配置是正常分支，返回时不应覆盖用户最近编辑的精批请求').toBe(updated)
  await button(page, '关闭').click()
  await expect(entry).toHaveValue(original)
})

test('E2 特殊字符与超长作文，强刷返回正在写的页签', async ({ page }) => {
  const input = await selectEssay(page)
  const raw = '资料 <角括号> ＆「明日」\n🙂。' + '日本語の文章です。'.repeat(650)
  await input.fill(raw)
  const value = await input.inputValue()
  expect(value.length).toBeGreaterThan(3000)
  expect(raw.startsWith(value)).toBe(true)
  const start = Date.now()
  await button(page, '提交作文').click()
  const feedback = unit(page).locator('.correction .feedback')
  await expect(feedback).toBeVisible()
  await expect(feedback).toContainText(/重复|请分段|过长/)
  const elapsedMs = Date.now() - start
  await record(page, 'E-2a-long-answer', {
    submitted: value.length,
    raw: raw.length,
    elapsedMs,
    feedback: await feedback.innerText(),
  })
  await page.reload()
  await expect(page.locator('.writing-tabs')).toBeVisible()
  const active = await page.locator('.writing-tabs button[aria-pressed=true]').innerText()
  const after = await unit(page).getByRole('textbox').first().inputValue()
  await record(page, 'E-2b-write-refresh', {
    active,
    immediateLength: after.length,
    originalLength: value.length,
  })
  expect.soft(active, 'E-2 刷新后继续作文，避免跳到空白默写').toContain('作文')
  expect.soft(after.length, 'E-2 恢复本页长草稿').toBe(value.length)
  if (!active.includes('作文')) await unit(page).getByRole('button', { name: /作文/ }).first().click()
  await expect(input).toHaveValue(value)
})

test('E3 强制刷新中断听写与小测，返回相同句和题', async ({ page }) => {
  const draft = '十一秒の間に、何が起こったのでしょう。'
  await page.goto('/#lesson/95/1')
  await button(page, '下一句').click()
  const entry = unit(page).getByRole('textbox').first()
  await entry.fill(draft)
  const before = await page.locator('.utterance.chosen button').first().innerText()
  await page.reload()
  const line = await page.locator('.utterance.chosen button').first().innerText()
  const after = await entry.inputValue()
  await record(page, 'E-3a-listen-refresh', { before, line, draft, after })
  expect.soft(line, 'E-3a 听写第2句不应回到第1句').toBe(before)
  expect.soft(after, 'E-3a 刷新后当前句与其草稿应一致').toBe(draft)
  if (line !== before) await button(page, '下一句').click()
  await expect(entry).toHaveValue(draft)
  await page.goto('/#lesson/1/5')
  const quiz = unit(page).locator('.segments')
  await quiz.getByRole('button', { name: /听力/ }).click()
  const wrong = unit(page).locator('.answer').filter({ hasText: '英语' })
  await wrong.click()
  await expect(wrong).toHaveAttribute('aria-pressed', 'true')
  const prior = await quiz.locator('button[aria-pressed=true]').innerText()
  await page.reload()
  const active = await quiz.locator('button[aria-pressed=true]').innerText()
  await record(page, 'E-3b-quiz-refresh', {
    prior,
    active,
    selected: await page.locator('.answer[aria-pressed=true]').allTextContents(),
  })
  expect.soft(active, 'E-3b 小测先做第3题，强刷后仍应看到该题与判定').toBe(prior)
  if (active !== prior) await quiz.getByRole('button', { name: /听力/ }).click()
  await expect(wrong).toHaveAttribute('aria-pressed', 'true')
  await expect(unit(page).locator('.feedback')).toContainText('日语')
})

test('E4 受控 401、断网刷新、麦克风拒绝仍可复述，损坏存档不覆盖', async ({ page, context }) => {
  let calls = 0
  await context.grantPermissions([])
  await context.route('https://qa.invalid/**', async (route) => {
    const req = route.request()
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'Authorization, Content-Type',
      'access-control-allow-methods': 'POST, OPTIONS',
    }
    if (req.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers })
      return
    }
    calls++
    await route.fulfill({ status: 401, headers, json: { error: { message: 'QA unauthorized' } } })
  })
  await page.goto('/')
  await onlineReady(page)
  await button(page, '设置').click()
  await page.getByLabel('Base URL').fill('https://qa.invalid/v1')
  await page.getByLabel('API Key').fill('offline-fixture-rejected')
  await page.getByLabel('日常模型 Model').fill('qa-denied')
  await button(page, '测试连接').click()
  await expect(modal(page)).toContainText('密钥校验失败')
  await record(page, 'E-4a-401', { calls })
  await button(page, '保存设置').click()
  await expect(modal(page)).toContainText('已保存到此浏览器')
  await button(page, '关闭').click()
  await button(page, '小晴伴学').click()
  const dialog = modal(page)
  await dialog.getByRole('textbox').first().fill('助词は的读音是什么？')
  await button(page, '发送').click()
  await expect(dialog).toContainText('已切换到本地辅导')
  await expect(dialog).toContainText('本地练习')
  expect(calls).toBe(2)
  await button(page, '关闭').click()
  await context.setOffline(true)
  try {
    await page.goto('/#lesson/1/2')
    await page.reload()
    await button(page, '开始录音').click()
    await expect(unit(page)).toContainText(/麦克风权限被拒绝|麦克风不可用|录音意外中止/)
    const answer = '田中先生、おはようございます。リンです。学生です。よろしくお願いします。'
    await unit(page).getByRole('textbox').first().fill(answer)
    await button(page, '提交复述').click()
    await expect(unit(page)).toContainText('已完成形式检查')
    await record(page, 'E-4b-permission-offline', {
      calls,
      online: await page.evaluate(() => navigator.onLine),
    })
    await button(page, '备份与恢复').click()
    const before = await dialog.locator('.soft').first().innerText()
    const brokenList = [
      '{"format":',
      '{"locked":true,"profile":[]}',
      '{"format":"hiyori/1","locked":false,"profile":{"name":"bad"},"checksum":"eA=="}',
    ]
    for (const broken of brokenList) {
      await page.locator('input[type=file]').setInputFiles({
        name: 'damaged.json',
        mimeType: 'application/json',
        buffer: Buffer.from(broken),
      })
      await expect(dialog).toContainText(/损坏|校验不通过|版本不兼容/)
      await expect(button(page, '确认恢复')).toHaveCount(0)
      expect(await dialog.locator('.soft').first().innerText()).toBe(before)
    }
    await record(page, 'E-4c-import-rejected', { calls, invalidArchives: brokenList.length })
    await button(page, '关闭').click()
    await page.reload()
    await expect(unit(page).getByRole('textbox').first()).toHaveValue(answer)
    await button(page, '小晴伴学').click()
    await expect(dialog).toContainText(/网络离线/)
    await dialog.getByRole('textbox').first().fill('我正在离线练习，请说明话题助词。')
    await button(page, '发送').click()
    await expect(dialog).toContainText('本地练习')
    expect(calls).toBe(2)
    await record(page, 'E-4d-local-tutor', { calls, online: await page.evaluate(() => navigator.onLine) })
  } finally {
    await context.setOffline(false)
  }
})

test('E5 连击答题与交卷按钮后仅产生一份成绩', async ({ page }) => {
  await page.goto('/#exam/boss7')
  await button(page, '自由练习').click()
  const selected = page.locator('.answer-grid button').first()
  await selected.click({ clickCount: 12, delay: 3 })
  await expect(page.locator('.numbers .filled')).toHaveCount(1)
  await button(page, '标记回看').click()
  await page.reload()
  await expect(page.locator('.numbers .flagged')).toHaveCount(1)
  await expect(selected).toHaveAttribute('aria-pressed', 'true')
  await button(page, '交卷').click()
  await button(page, '确认交卷').click({ clickCount: 8, delay: 5 })
  await expect(page.getByTestId('score')).toBeVisible()
  const result = await page.getByTestId('score').innerText()
  const overlay = page.getByRole('dialog', { name: '日中词典' })
  await page.waitForTimeout(180)
  const intercepted = await overlay.isVisible()
  await record(page, 'E-5a-after-burst', {
    result,
    intercepted,
    query: intercepted ? await overlay.getByRole('textbox').first().inputValue() : '',
  })
  expect.soft(intercepted, 'E-5 交卷后的快速连点不应因误选文字弹出查词框').toBe(false)
  if (intercepted) await page.keyboard.press('Escape')
  await button(page, '试卷与历史成绩').click()
  const rows = page.locator('button.exam-block')
  await expect(rows).toHaveCount(1)
  await record(page, 'E-5-no-double-score', {
    result,
    count: await rows.count(),
    answerClicks: 12,
    submitClicks: 8,
  })
})
