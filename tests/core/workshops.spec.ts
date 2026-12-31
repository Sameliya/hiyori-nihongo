import { test, expect, artifact } from '../observe'
import type { Profile } from '../../src/lib/profile'
import { writeFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
const profile = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
test('汉字音读与同形异义 · 实际播放、错误重练、分组复习和刷新', async ({ page }) => {
  const hit = (s: string) => page.getByRole('button', { name: s, exact: true }).first().click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    const original = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener(
        'playing',
        () => {
          if (this.currentSrc.startsWith('blob:'))
            document.body.dataset.heard = String(Number(document.body.dataset.heard || 0) + 1)
        },
        { once: true },
      )
      return original.call(this)
    }
  })
  await page.goto('/')
  await hit('更多')
  await page.locator('[aria-controls="tools-study"]').click()
  await page.getByRole('button', { name: /^汉字音读/ }).click()
  await expect(page.locator('.phonetic-rail')).toContainText('dōng')
  const search = page.getByLabel('查找词语')
  await search.fill('dong')
  await expect(page.locator('.reading-example')).toContainText('東京')
  await search.fill('方法')
  await expect(page.locator('.reading-example b')).toHaveText('ほうほう')
  await search.fill('出発')
  await hit('听出発的读音')
  await expect(page.locator('body')).toHaveAttribute('data-heard', '1')
  await hit('展开对照表')
  await expect(page.locator('table')).toContainText('しゅっぱつ')
  await hit('开始练习')
  await page.getByLabel('输入假名读音').fill('しゅつはつ')
  await hit('核对读音')
  await expect(page.locator('.pronunciation-diff')).toContainText('促音')
  await expect(page.locator('.workshop-test')).toContainText('促音化')
  await hit('查看结果')
  await hit('只练错词')
  await hit('看选项')
  await page.locator('.workshop-test .answer').filter({ hasText: 'しゅっぱつ' }).click()
  await expect(page.locator('.workshop-test')).toContainText('答对了')
  await hit('查看结果')
  await hit('去复习')
  await expect(page.locator('.review')).toContainText('汉字音读')
  const sid = 'l1:sound:出発'
  await expect.poll(async () => (await profile(page)).mistakes[sid]?.solved).toBe(true)
  const sc = (await profile(page)).cards['err:' + sid]
  expect(sc.memory.reps).toBeGreaterThan(0)
  await hit('更多')
  await page.locator('[aria-controls="tools-study"]').click()
  await page.getByRole('button', { name: /^中日同形词/ }).click()
  await search.fill('大丈夫')
  await expect(page.locator('.compare-card')).toContainText('男子汉')
  await hit('听大丈夫的读音')
  await expect(page.locator('body')).toHaveAttribute('data-heard', '2')
  await hit('听例句')
  await expect(page.locator('body')).toHaveAttribute('data-heard', '3')
  await hit('开始练习')
  await page.locator('.workshop-test .answer').filter({ hasText: '男子汉' }).click()
  await expect(page.locator('.workshop-test .feedback')).toContainText('婉拒')
  await hit('查看结果')
  await hit('去复习')
  await expect(page.locator('.review-advice')).toContainText('大丈夫')
  await expect(page.locator('.review-advice')).not.toContainText('第 01 站')
  await hit('回到「大丈夫」')
  await expect(page.locator('.compare-card h2')).toHaveText('大丈夫')
  await hit('查看复习卡')
  await page.getByRole('button', { name: /开始复习/ }).click()
  await hit('显示答案')
  await expect(page.locator('.review-card .prewrap').last()).toContainText('だいじょうぶ')
  await hit('结束本组')
  await page.getByRole('button', { name: /错题本/ }).click()
  await page.locator('.error-item').filter({ hasText: '大丈夫' }).click()
  await page.locator('dialog .answer').filter({ hasText: '不用了' }).click()
  await expect(page.locator('dialog')).toContainText('已订正')
  await hit('关闭')
  await page.goto('/#contrast')
  await search.fill('勉強')
  await hit('加入复习')
  await hit('已加入复习')
  await page.getByRole('button', { name: /开始复习/ }).click()
  await expect(page.locator('.review-card')).toContainText('勉強')
  await hit('显示答案')
  await expect(page.locator('.review-card')).toContainText('学习')
  await page.locator('.rating button').nth(2).click()
  const id = 'l1:meaning:勉強'
  await expect.poll(async () => (await profile(page)).cards[id]?.memory.reps).toBe(1)
  const state = await profile(page)
  expect(state.mistakes['l1:meaning:大丈夫'].solved).toBe(true)
  await page.reload()
  await expect(page.locator('.review')).toContainText('中日同形词')
  const after = await profile(page)
  expect(after.cards[id]).toEqual(state.cards[id])
  expect(after.cards['err:' + sid]).toEqual(sc)
  writeFileSync(
    artifact('workshop-queue.json'),
    JSON.stringify(
      {
        soundReps: sc.memory.reps,
        wrongThenCorrected: state.mistakes['l1:meaning:大丈夫'].solved,
        queuedBefore: state.cards[id],
        queuedAfter: after.cards[id],
      },
      null,
      2,
    ),
  )
})
test('第 95 站 · 外层主判断、内层缩进、读音边界、自测反馈和生词高亮', async ({ page }) => {
  await page.goto('/#lesson/95/3')
  const reading = page.locator('.reading')
  await expect(reading.locator('rt').first()).toBeVisible()
  await expect(page.locator('.parsed .fragment.outer')).toHaveCount(2)
  await expect(page.locator('.main-clause')).toContainText('原因')
  expect(
    await page.locator('.parsed .fragment.outer').evaluateAll((nodes) =>
      nodes.map((node) => {
        const copy = node.cloneNode(true) as HTMLElement
        copy.querySelectorAll('rt,.role').forEach((x) => x.remove())
        return copy.textContent
      }),
    ),
  ).toEqual(['考え直したのは、', '分かったからではない。'])
  await expect(reading.locator('[data-word="かける"]')).toHaveText('かけて')
  await expect(reading.locator('[data-word="いる"]').last()).toHaveText('いた')
  await reading.locator('[data-word="録音"]').first().click()
  await expect(page.locator('dialog .word-card strong').first()).toHaveText('録音')
  await page.locator('dialog .word-card').first().getByRole('button', { name: '加入生词本' }).click()
  await expect(page.locator('.modal-status')).toBeVisible()
  await page.getByRole('button', { name: '关闭', exact: true }).click()
  await page.getByRole('button', { name: '高亮生词' }).click()
  await expect(reading.locator('.mark-saved .saved[data-word="録音"]').first()).toBeVisible()
  await page.getByRole('button', { name: '主干自测' }).click()
  await expect(page.locator('.test-fragment')).toHaveCount(4)
  await page.locator('.test-fragment:not([data-fragment="12"])').first().click()
  await expect(page.locator('.clause-test .warn')).toBeVisible()
  await page.locator('.test-fragment[data-fragment="12"]').click()
  await expect(page.locator('.breakdown')).toContainText('答对了')
  await expect.poll(async () => (await profile(page)).mistakes['clause:95']?.solved).toBe(true)
  await page.locator('.fragment').nth(6).click()
  await expect(page.locator('.fragment-note')).toBeVisible()
  await page.reload()
  await expect(page.locator('.fragment').nth(6)).toHaveAttribute('aria-pressed', 'true')
})

test('在复习卡中订正同一错题后，返回和跨标签页都不会重复排期', async ({ page, context }) => {
  const click = (s: string) => page.getByRole('button', { name: s, exact: true }).first().click()
  await page.goto('/#lesson/95/3')
  await click('主干自测')
  await page.locator('.test-fragment:not([data-fragment="12"])').first().click()
  await click('复习')
  await expect(page).toHaveURL(/#today$/)
  await click('全部复习卡')
  await expect(page).toHaveURL(/#review$/)
  await page.getByRole('button', { name: /开始复习/ }).click()
  await click('显示答案')
  const other = await context.newPage()
  await other.goto('/#review')
  await other.getByRole('button', { name: /开始复习/ }).click()
  await other.getByRole('button', { name: '显示答案' }).click()
  await click('重新作答')
  await page.locator('dialog button.answer').filter({ hasText: '分かったからではない' }).click()
  await expect(page.locator('dialog')).toContainText('已订正')
  await click('关闭')
  await expect(page.locator('.rating')).toHaveCount(0)
  await expect(page.locator('.review')).toContainText('本组已完成')
  await expect(other.locator('.review')).toContainText('本组已完成')
  await expect(other.locator('.rating')).toHaveCount(0)
  await other.close()
  const state = await profile(page)
  expect(state.cards['err:clause:95'].memory.reps).toBe(1)
  expect(state.log.filter((e) => e.id.startsWith('review:err:clause:95:'))).toHaveLength(1)
  await click('返回复习卡')
  await expect(page.locator('.schedule')).toContainText('复习 1 次')
  await page.reload()
  await expect(page.locator('.schedule')).toContainText('复习 1 次')
})
