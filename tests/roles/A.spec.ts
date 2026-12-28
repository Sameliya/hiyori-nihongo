import { test, expect, record } from '../observe'
import type { Page } from '@playwright/test'

function buttons(page: Page) {
  return (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' }).first()
}

// Follow the SVG that the user can see. Only mouse input reaches the canvas.
async function draw(page: Page, number: number, reverse = false) {
  const guide = page.locator('[data-stroke="' + number + '"]').first()
  await page.locator('canvas').first().scrollIntoViewIfNeeded()
  const points = await guide.evaluate((node) => {
    const path = node as SVGPathElement
    const transform = path.getScreenCTM()!
    return Array.from({ length: 28 }, (_, n) => {
      const transformed = path
        .getPointAtLength((path.getTotalLength() * n) / 27)
        .matrixTransform(transform)
      return { x: transformed.x, y: transformed.y }
    })
  })
  if (reverse) points.reverse()
  for (const [index, p] of points.entries()) {
    await page.mouse.move(p.x, p.y)
    if (!index) await page.mouse.down()
  }
  await page.mouse.up()
}

test('A1 从地图开始，用反向笔画试错，辨别シ与ツ并重开图鉴', async ({ page }) => {
  const b = buttons(page)
  await page.goto('/')
  await expect(b(/五十音启程/)).toBeVisible()
  await record(page, 'A-01-home')
  await b(/五十音启程/).click()
  await expect(page.getByText(/安.*草书演变/)).toBeVisible()
  await b('听发音').click()
  await expect(b('停止播放')).toBeVisible()
  await b('动手写').click()
  await expect(page.getByText(/从红点起笔/)).toBeVisible()
  await b('笔顺示范').click()
  await expect(b('结束示范')).toBeVisible()
  await b('结束示范').click()
  await draw(page, 1, true)
  await expect(page.getByText(/方向反了/)).toBeVisible()
  await record(page, 'A-02-reverse-stroke')
  for (const n of [1, 2, 3]) await draw(page, n)
  await expect(page.getByText(/描红完成/)).toBeVisible()
  await record(page, 'A-03-ink-complete')
  await b('片假名').click()
  await b('シ').click()
  await b('辨形').click()
  await expect(page.getByRole('heading', { name: /根据线索找字/ })).toBeVisible()
  const reveal = page
    .getByRole('complementary')
    .getByRole('button', { name: 'シ', exact: true, pressed: true })
  await record(page, 'A-04-shape-prompt', { answerMarkedInAtlas: await reveal.isVisible() })
  expect.soft(await reveal.isVisible(), 'A-04 记忆题揭晓前不应在图鉴高亮目标字').toBeFalsy()
  await b('ツ').click()
  await expect(page.getByRole('status').filter({ hasText: /右上/ })).toBeVisible()
  await record(page, 'A-05-shape-miss')
  await b('再试一次').click()
  await b('シ').click()
  await expect(page.getByText(/已练 2 \/ 219/)).toBeVisible()
  await page.reload()
  await expect(page.getByText(/已练 2 \/ 219/)).toBeVisible()
  await expect(b('片假名')).toHaveAttribute('aria-pressed', 'true')
  await b('特殊拍').click()
  await expect(b('ッ')).toBeVisible()
  await b('ー').click()
  await expect(page.getByText(/横线像伸长的皮筋/)).toBeVisible()
  await record(page, 'A-06-katakana-long', { script: await b('片假名').getAttribute('aria-pressed') })
  expect
    .soft(await b('片假名').getAttribute('aria-pressed'), 'A-06 点长音符后仍应留在片假名')
    .toBe('true')
  await b('进入 Day 01').click()
  await expect(page.getByRole('heading', { name: /初见，博多/ })).toBeVisible()
})

test('A2 初课热身与助词听写，重开第二天的错题，第三天识别促音', async ({ page }) => {
  const b = buttons(page)
  const main = page.getByRole('main')
  const entry = main.getByRole('textbox').first()
  await page.goto('/')
  await b('开始学习').click()
  await b('看参考思路').click()
  await expect(main).toContainText('六拍')
  await b(/学完新知/).click()
  await b('播放单句').click()
  await entry.fill('わたしわりんです')
  await b('提交听写').click()
  await expect(main).toContainText('1 处差异')
  await expect(main).toContainText('助词')
  await record(page, 'A-07-particle-miss', { typed: await entry.inputValue() })
  await entry.fill('わたしはりんです')
  await b('提交听写').click()
  await expect(main).toContainText('拼写正确')
  await b('后一天').click()
  await expect(page.getByRole('heading', { name: /玄关里的三把伞/ })).toBeVisible()
  await b(/过关小测/).click()
  await b(/^\d+ 自己的/).click()
  await expect(main).toContainText('妈妈的')
  await page.reload()
  await expect(b('再答一次')).toBeVisible()
  await expect(main).toContainText('红伞')
  await record(page, 'A-08-day2-restored')
  await b('再答一次').click()
  await b(/^\d+ 妈妈的/).click()
  await expect(main).toContainText('1 / 3')
  await b('后一天').click()
  await expect(page.getByRole('heading', { name: /港口的两张船票/ })).toBeVisible()
  await b(/听力听写/).click()
  await b('播放单句').click()
  await entry.fill('これはだれのきぷですか')
  await page.reload()
  await expect(entry).toHaveValue('これはだれのきぷですか')
  await b('提交听写').click()
  await expect(main).toContainText('1 处差异')
  await expect(main).toContainText('促音')
  await record(page, 'A-09-day3-sokuon', { typed: await entry.inputValue() })
  await entry.fill('これはだれのきっぷですか')
  await b('提交听写').click()
  await expect(main).toContainText('拼写正确')
})

test('A3 初读遇生词，核对皆さん、から、まし、どうぞ的在句含义', async ({ page }) => {
  const b = buttons(page)
  await page.goto('/')
  await b('开始学习').click()
  await b(/分级精读/).click()
  const dialog = page.getByRole('dialog')
  for (const [slug, label, expected] of [
    ['minasan', /^皆/, /大家|各位/],
    ['kara', /^から/, /起点|出发点|来源|来自|从……/],
    ['mashi', /^(?:まし|来.*まし)/, /礼貌.*过去|过去.*礼貌|敬体.*过去|过去.*敬体|礼貌体.*连用/],
    ['douzo', /^どうぞ/, /请|敬请/],
  ] as const) {
    await b(label).click()
    await expect(dialog).toBeVisible()
    const dictionary = (await dialog.innerText()).split('仅摘抄选段').at(-1)!.trim()
    await record(page, 'A-10-' + slug, { entry: dictionary.slice(0, 500) })
    expect.soft(dictionary.slice(0, 180), 'A-10 ' + slug + ' 应优先解释在此句中的含义').toMatch(expected)
    await b('关闭').click()
  }
})

test('A4 试错后修正，拒绝假名顺序串、畸形助词与肯否翻转', async ({ page }) => {
  const b = buttons(page)
  await page.goto('/')
  await b('开始学习').click()
  for (const [type, bad, good, key] of [
    [
      '复述',
      'かきくけこ。',
      '田中先生、おはようございます。リンです。留学生です。よろしくお願いします。',
      'speech',
    ],
    ['造句', '私はをです。', '私は学生です。', 'particle'],
    ['翻译', '私は会社員ではありません。', '私は会社員です。', 'negation'],
  ] as const) {
    if (type === '复述') await b(/口语跟读/).click()
    else {
      if (type === '造句') await b(/主动写作/).click()
      await b(type).click()
    }
    const box = page.getByRole('textbox', { name: new RegExp('你的' + type) })
    const result = page.getByRole('main').getByRole('status').first()
    await box.fill(bad)
    await b('提交' + type).click()
    await expect(result).toBeVisible()
    await result.scrollIntoViewIfNeeded()
    const feedback = await result.innerText()
    await record(page, 'A-11-' + key, { input: bad, feedback })
    expect.soft(feedback, 'A-11 ' + key + ' 不应全绿放行').toMatch(/建议修改|△|重新|有待|请修改/)
    if (await b('回去修改').isVisible()) await b('回去修改').click()
    await box.fill(good)
    await b('提交' + type).click()
    await expect(result).toContainText('已完成形式检查')
    await record(page, 'A-12-' + key, { input: good, feedback: await result.innerText() })
  }
})
