import { quiet } from '../../scripts/quiet-media.mjs'
import { test, expect, record } from '../observe'
import { planFor } from '../../content/station'
import { readSources } from '../../scripts/parse'
const { courses } = readSources()
test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
})
test('完整第 01 课 · 录音回放、音频、听写、译文、主动输出和御朱印', async ({ page, isMobile }) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).first().click()
  const d = courses[0]
  await page.goto('/')
  await click('从第 1 站出发 已经认识假名')
  await page.locator('.lesson-practice > summary').click()
  await page.locator('.lesson-question summary').click()
  await expect(page.locator('.lesson-question details')).toHaveAttribute('open', '')
  await click('学完词句，练听写')
  await page.getByLabel('语速', { exact: true }).selectOption('0.75')
  await click('单句循环')
  await click('播放单句')
  await click('显示原文')
  await click('显示译文')
  await expect(page.locator('.dialogue')).toContainText(d.listen[1].zh)
  await page.locator('textarea').fill('わたしわりんです')
  await click('提交听写')
  await expect(page.getByText(/助词的读音和写法/)).toBeVisible()
  await record(page, 'core-dictation', { miss: 'わ', correction: 'は' })
  await page.locator('textarea').fill('わたしはりんです')
  await click('提交听写')
  await click('完成，继续')
  await click('听范读')
  await expect(page.getByRole('button', { name: '停止范读' })).toBeVisible()
  if (!quiet) {
    await click('开始录音')
    await page.getByText(/录音中（[12]\/90 秒）/).waitFor()
    await click('停止录音')
    await click('回放录音')
    await expect(page.locator('audio')).toHaveJSProperty('paused', false)
    await expect(page.getByText('已核对，继续')).toBeVisible()
    await record(page, 'core-recording', {
      fakeAudio: true,
      clip: await page.locator('audio').evaluate((el: HTMLAudioElement) => ({
        duration: el.duration,
        recorded: el.currentTime,
        ended: el.ended,
      })),
    })
  } else {
    await click('停止范读')
  }
  await page.locator('textarea').fill(d.speak[1])
  await click('提交复述')
  await click('完成，继续')
  await click('注音开')
  await expect(page.locator('.reading rt')).toHaveCount(0)
  await click('注音关')
  await page.locator('.reading [data-word="留学生"]').click()
  await expect(page.getByLabel('查词内容')).toHaveValue('留学生')
  await page.locator('dialog').getByRole('button', { name: '加入生词本', exact: true }).first().click()
  await page.locator('.source-excerpt summary').click()
  await click('摘抄原文')
  await click('关闭')
  await page.locator('.parse-switch[aria-expanded=true]').click()
  await expect(page.locator('.parsed')).toHaveCount(0)
  await page.locator('.parse-switch').click()
  await expect(page.locator('.parsed .fragment')).toHaveCount(3)
  await click('下一段')
  await click('去文中选句')
  await page.locator('.clue-fragment').nth(d.clue.correct).click()
  await click('核对依据')
  await expect(page.locator('.clue-report')).toContainText(d.clue.why)
  await click('进入写作')
  await page.locator('.jp-input textarea').fill(d.words[0].reading)
  await click('提交默写')
  await click('完成，继续')
  await page.locator('.jp-input textarea').fill('私わ学生です。')
  await click('提交造句')
  await expect(page.getByText(/话题助词读作わ/)).toBeVisible()
  await page.locator('.jp-input textarea').fill(d.grammar.example)
  await click('提交造句')
  await expect(page.locator('.feedback').first()).toContainText('已找到结构线索')
  await page.locator('.writing-tabs button').nth(2).click()
  await page.locator('.jp-input textarea').fill(d.translation[1])
  await click('提交翻译')
  await expect(page.locator('.correction')).toContainText('与示例一致')
  await page.locator('.writing-tabs button').nth(3).click()
  await page.locator('.jp-input textarea').fill(d.essay[2])
  await click('提交作文')
  await expect(page.locator('.sentence-note')).toHaveCount(4)
  await expect(page.locator('.correction .feedback')).not.toHaveClass(/\bok\b/)
  await click('自评后记录练习')
  for (const q of d.quiz) {
    await page.locator('.answer').filter({ hasText: q.answers[0] }).first().click()
    if (q !== d.quiz.at(-1)) await click('下一项')
  }
  await expect(page.getByText('已收下加练御朱印')).toBeVisible()
  await record(page, 'core-day1-complete', { fakeMedia: true })
  await page.reload()
  await expect(page.getByText('已收下加练御朱印')).toBeVisible()
  await click('看路线')
  await expect(page.locator('.journey-notes .course-count')).toHaveAttribute('data-count', '1')
  await expect(page.locator('.travel-progress progress')).toHaveAttribute('value', '0')
  if (isMobile) {
    await click('更多')
    await page.locator('[aria-controls="tools-notebook"]').click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /御朱印与成就/ })
      .click()
  } else {
    await click('御朱印')
  }
  await expect(page.locator('.stamps .won')).toHaveCount(1)
  await click('旅途见闻')
  await expect(page.locator('dialog')).toContainText(d.culture[0])
})
test('划选日文摘抄，收藏标签、导出、转入复习', async ({ page }) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).first().click()
  await page.goto('/#lesson/1/3')
  await click('注音开')
  await expect(page.locator('.reading rt')).toHaveCount(0)
  const token = page.locator('.reading [data-word="留学生"]').first()
  await token.evaluate(async (el) => {
    await document.fonts.ready
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
  })
  await expect(token).toBeInViewport({ ratio: 1 })
  const rect = (await token.boundingBox())!
  await page.mouse.move(rect.x + 1, rect.y + rect.height / 2)
  await page.mouse.down()
  await page.mouse.move(rect.x + rect.width - 1, rect.y + rect.height / 2, { steps: 9 })
  await page.mouse.up()
  await expect(page.getByLabel('查词内容')).toHaveValue('留学生')
  await page.locator('.source-excerpt summary').click()
  await click('仅摘抄选段')
  await click('关闭')
  await click('更多')
  await page.locator('[aria-controls="tools-notebook"]').click()
  await page.getByRole('button', { name: /生词本与摘抄/ }).click()
  await click('摘抄')
  await click('添加标签')
  await page.getByLabel('标签内容').fill('留学 第一周')
  await click('保存标签')
  await click('加入复习')
  await expect(page.getByText('已在复习', { exact: true })).toBeVisible()
  const download = page.waitForEvent('download')
  await click('导出筛选结果')
  const file = await download
  const { readFileSync } = await import('node:fs')
  const data = JSON.parse(readFileSync(await file.path(), 'utf8'))
  expect(data[0].front).toBe('留学生')
  expect(data[0].tags).toEqual(['留学', '第一周'])
  await click('去复习')
  await page.getByRole('button', { name: /开始复习/ }).click()
  await click('显示答案')
  await page.locator('.rating button').nth(1).click()
  await expect(page.getByText('本组已完成')).toBeVisible()
  await record(page, 'core-collection', { entry: data[0].front, tags: data[0].tags })
})

test('长篇精读 · 字号与行距跨课保留，切换注音后全文仍能在屏幕内换行', async ({ page }) => {
  await page.goto('/#lesson/95/3')
  const passage = page.locator('.reader-sheet .reading')
  await expect(passage).toHaveCSS('font-size', '20px')
  await page.locator('.reading-guide summary').click()
  const large = page.getByRole('group', { name: '日文字号' }).getByRole('button', { name: '26' })
  const loose = page.getByRole('group', { name: '日文行距' }).getByRole('button', { name: '宽松' })
  await large.click()
  await loose.click()
  await expect(large).toHaveAttribute('aria-pressed', 'true')
  await expect(loose).toHaveAttribute('aria-pressed', 'true')

  async function checkLayout(lineSpacing: number) {
    await expect(passage).toHaveCSS('font-size', '26px')
    const layout = await passage.evaluate(async (el) => {
      await document.fonts.ready
      const text = getComputedStyle(el)
      return {
        spacing: parseFloat(text.lineHeight) / parseFloat(text.fontSize),
        overflow: el.scrollWidth - el.clientWidth,
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      }
    })
    expect(layout.spacing).toBeCloseTo(lineSpacing)
    expect(layout.overflow).toBeLessThanOrEqual(1)
    expect(layout.pageOverflow).toBeLessThanOrEqual(0)
  }
  await checkLayout(2.7)
  await page.goto('/#lesson/91/3')
  await expect(page.getByRole('heading', { name: planFor(91).topic, exact: true })).toBeVisible()
  await page.reload()
  await checkLayout(2.7)
  await expect(passage.locator('rt').first()).toBeAttached()
  await page.getByRole('button', { name: '注音开', exact: true }).click()
  await expect(passage.locator('rt')).toHaveCount(0)
  await checkLayout(2.25)
  await expect(page.locator('.culture-foot')).toContainText(courses[90].culture[1])
})

test('写作工坊 · 终章回信直达作文，造句入口仍能单独打开', async ({ page }) => {
  for (const [path, task] of [
    ['100/4/essay', '作文'],
    ['33/4/sentence', '造句'],
  ]) {
    await page.goto('/#lesson/' + path)
    await expect(page.locator('.writing-tabs button[aria-pressed=true]')).toHaveText(task)
    await expect(page.locator('.jp-input textarea')).toBeEditable()
    await expect(page.getByRole('button', { name: '提交' + task, exact: true })).toBeVisible()
  }
})
