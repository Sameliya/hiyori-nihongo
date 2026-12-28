import { test, expect, record } from '../observe'
import type { Page } from '@playwright/test'

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' }).first()

async function enter(page: Page, day: number) {
  await page.goto('/')
  await button(page, '全部关卡').click()
  const dialog = page.getByRole('dialog', { name: '百日关卡' })
  await dialog.getByRole('textbox', { name: '查找关卡' }).fill(String(day))
  await dialog.getByRole('button', { name: new RegExp('^Day ' + day + ' ') }).click()
  await button(page, '开始学习').click()
  await expect(page.getByRole('combobox', { name: '跳转课程' })).toHaveValue(String(day))
}
async function changeDay(page: Page, day: number) {
  await page.getByRole('combobox', { name: '跳转课程' }).selectOption(String(day))
  await expect(page.getByRole('combobox', { name: '跳转课程' })).toHaveValue(String(day))
}

test('B 从 Day 60 进阶至 95、100，逐段还原限定、主干、省略并回看原文', async ({ page }) => {
  await enter(page, 60)
  for (const [day, floor, phrase] of [
    [60, 4, '公開'],
    [95, 13, '分かったからではない'],
    [100, 11, 'よみがえりました'],
  ] as const) {
    if (day !== 60) await changeDay(page, day)
    await button(page, /^分级精读/).click()
    const body = page.locator('.passage.reading')
    await expect(body).toBeVisible()
    const ruby = body.locator('rt')
    const toggler = button(page, /^注音/)
    if ((await toggler.getAttribute('aria-pressed')) !== 'true') await toggler.click()
    const rubyCount = await ruby.count()
    expect(rubyCount).toBeGreaterThan(day === 60 ? 8 : 40)
    await toggler.click()
    await expect(ruby.first()).not.toBeVisible()
    const raw = await body.innerText()
    expect(raw).toContain(phrase)
    await button(page, '对照译文').click()
    await expect(button(page, '收起译文')).toBeVisible()
    const parts = page.locator('.breakdown .parsed button')
    const count = await parts.count()
    expect(count).toBeGreaterThanOrEqual(floor)
    await button(page, '点亮全句').click()
    await expect(page.locator('.breakdown .parsed .lit')).toHaveCount(count)
    await parts.filter({ hasText: phrase }).last().click()
    await expect(page.locator('.breakdown .parsed .lit')).toHaveCount(1)
    const note = page.locator('.breakdown [aria-live]')
    expect((await note.innerText()).length).toBeGreaterThan(24)
    await page.locator('.breakdown').scrollIntoViewIfNeeded()
    await record(page, 'B-read-' + day, {
      rubyCount,
      count,
      rawLength: raw.length,
      explanation: await note.innerText(),
    })
    if (day === 95) {
      await expect(note).toContainText('からである')
      await button(page, /14 省略/).click()
      await expect(note).toContainText('编辑者')
      await button(page, '上一段').click()
      await expect(note).toContainText('からである')
      const a = page.getByRole('group', { name: '作答选项' })
      await a.getByRole('button', { name: /同じ間にも複数/ }).click()
      await expect(page.locator('.question-card .feedback')).toContainText('回答正确')
      await record(page, 'B-95-scope', {
        explanation: await page.locator('.question-card .feedback').innerText(),
      })
    }
  }
})

test('B N1 让步句辨析，行う的意愿形不能误批为行く，残句不能给完成', async ({ page }) => {
  await enter(page, 95)
  await button(page, /主动写作/).click()
  await button(page, '造句').click()
  const field = page.getByRole('textbox', { name: '在这里写下你的造句' })
  const submitted = page.locator('.correction')
  const incomplete = '録音の全体を逐語録に書き起こすことができないまでも。'
  await field.fill(incomplete)
  await button(page, '提交造句').click()
  await expect(submitted).toBeVisible()
  await record(page, 'B-95-incomplete', { input: incomplete, feedback: await submitted.innerText() })
  expect
    .soft(await submitted.innerText(), '「ないまでも」缺后续最低要求，不能作为完成的限定造句')
    .toContain('建议修改')
  const valid = '録音をすべて公開しないまでも、せめて読者と一緒に検証を行いたい。'
  await field.fill(valid)
  await button(page, '提交造句').click()
  await expect(submitted).toBeVisible()
  const feedback = await submitted.innerText()
  await record(page, 'B-95-volition', { input: valid, feedback })
  expect
    .soft(feedback, '五段动词行う的意愿形「行いたい」成立，误教「去」会强化知识错误')
    .not.toContain('去的て形')
  expect.soft(feedback, '语法完整且有正确接续的 N1 限定造句应完成形式检查').toContain('已完成形式检查')
})

const draft =
  'リンさん、お手紙をありがとう。地図の端を押さえていた人が、実はお母さんに電話を掛ける場所を探していたのだと聞いて、とても驚きました。明日は相手の言葉が途切れたときに、すぐに候補を並べず、まず自分がどう理解したかを伝えてみてください。その後で返ってきた答えと、自分が実際に変えた行動をノートに残せば、聞き方の変化が分かるでしょう。お返事を楽しみにしています。'
test('B 终章离线作文须反馈题面明确指定的两组语法，并保存重写稿', async ({ page }) => {
  await enter(page, 100)
  await button(page, /主动写作/).click()
  await button(page, '作文').click()
  const body = page.locator('.correction')
  const field = page.getByRole('textbox', { name: '在这里写下你的作文' })
  const task = await page.locator('h3.prompt').innerText()
  expect(task).toContain('あっての')
  expect(task).toContain('にもまして')
  await field.fill(draft)
  await button(page, '提交作文').click()
  await expect(body).toBeVisible()
  const feedback = await body.locator('.feedback').innerText()
  await record(page, 'B-100-constraints', { task, draft, feedback }, true)
  expect.soft(feedback, '缺两个可机械核对的指定形式应有可行动的提示').toMatch(/あっての/)
  expect.soft(feedback, '作文第二组任选一的目标应有专门提示').toMatch(/ないまでも|といえども|にもまして/)
  const revision = draft.replace(
    '明日は',
    '相手の応答あっての対話です。自分が話すことにもまして、聞き返すことも大切ですね。明日は',
  )
  await field.fill(revision)
  await button(page, '提交作文').click()
  await expect(body).toBeVisible()
  await record(page, 'B-100-revision', {
    revision,
    feedback: await body.locator('.feedback').innerText(),
  })
  expect.soft(await body.locator('.feedback').innerText()).toContain('已完成形式检查')
  expect(await body.locator('.sentence-note').count()).toBeGreaterThanOrEqual(5)
  await page.reload()
  await button(page, '作文').click()
  await expect(field).toHaveValue(revision)
})

test('B 加入第 95 天词汇、汉字与语法，分组完成 FSRS 回忆并验证排期', async ({ page }) => {
  await enter(page, 95)
  await button(page, '学完新知，加入复习').click()
  await button(page, '智能复习').click()
  await expect(page.getByRole('heading', { name: '20 张' })).toBeVisible()
  await button(page, '语法').click()
  await button(page, /开始复习/).click()
  await expect(page.locator('.review-face')).toContainText('ないまでも')
  await button(page, '显示答案').click()
  await expect(page.locator('.review-card')).toContainText('せめて')
  await record(page, 'B-fsrs-card', { answer: await page.locator('.review-card').innerText() })
  await button(page, /^记住/).click()
  await button(page, '返回队列').click()
  const schedule = page.locator('.schedule')
  const detail = await schedule.innerText()
  expect(detail).toContain('回忆 1 次')
  expect(detail).toContain('稳定度')
  await record(page, 'B-fsrs-result', { detail })
  await page.reload()
  await button(page, '语法').click()
  await expect(schedule).toContainText('回忆 1 次')
})

test('B N1 自由卷，从长读解跳到听解，实际播放、回看标记和断点', async ({ page }) => {
  await page.goto('/')
  await button(page, '模拟考').click()
  await button(page, /N1 完整模拟考/).click()
  await expect(page.getByText(/110 分钟/).first()).toBeVisible()
  await button(page, '自由练习').click()
  await button(page, '跳至第 63 题').click()
  const card = page.locator('.question-card')
  const length = (await card.locator('.passage').innerText()).length
  expect(length).toBeGreaterThan(200)
  await button(page, '标记回看').click()
  await card.getByRole('group').getByRole('button').nth(1).click()
  await record(page, 'B-n1-reading', { length, prompt: await card.locator('h3').innerText() }, true)
  await button(page, '跳至第 72 题').click()
  await button(page, '播放听力').click()
  const playing = button(page, /^停止/)
  await expect(playing).toBeVisible()
  // Revised N1 item 72 has nine turns plus its question. Verify the first transition itself.
  await expect(playing).toHaveText(/^停止\s*·\s*1\s*\/\s*10$/)
  await expect(playing).toHaveText(/^停止\s*·\s*2\s*\/\s*10$/, { timeout: 20000 })
  await record(page, 'B-n1-listening', { audio: await playing.innerText() })
  if (await playing.isVisible()) await playing.click()
  await page.reload()
  await expect(page.getByText(/第 72 题 \/ 101/)).toBeVisible()
  await button(page, '跳至第 63 题').click()
  await expect(button(page, '取消标记')).toBeVisible()
  await expect(card.getByRole('group').getByRole('button').nth(1)).toHaveAttribute('aria-pressed', 'true')
})

test('B 第 94 课不能把「なるべく」的词尾误认成表达行动目的的「べく」', async ({ page }) => {
  await enter(page, 94)
  await button(page, /主动写作/).click()
  await button(page, '造句').click()
  const field = page.getByRole('textbox', { name: '在这里写下你的造句' })
  const panel = page.locator('.correction .feedback')
  const adverb = '調査の結果は、なるべく早く参加者に伝えるつもりだ。'
  await field.fill(adverb)
  await button(page, '提交造句').click()
  await expect(panel).toBeVisible()
  await record(page, 'B-94-adverb', { input: adverb, feedback: await panel.innerText() })
  expect.soft(await panel.innerText(), 'なるべく表示尽量，不能作为目的接续通过').toContain('建议修改')
  const purpose = '署名の影響を確かめるべく、読む順序を変えて再び調査した。'
  await field.fill(purpose)
  await button(page, '提交造句').click()
  await expect(panel).toContainText('已完成形式检查')
  await button(page, 'AI 精批').click()
  const tutor = page.getByRole('dialog', { name: '小晴伴学' })
  await expect(tutor.getByRole('textbox')).toHaveValue(/署名の影響を確かめるべく/)
  await expect(tutor).toContainText('Day 94')
  await tutor.getByRole('button', { name: '发送' }).click()
  await expect(tutor).toContainText('本地')
  await expect(tutor).toContainText('对照表达')
  await record(page, 'B-94-offline-tutor', { localFeedback: (await tutor.innerText()).slice(0, 1100) })
})
