import { readRecord } from '../../src/lib/domains'
import type { Page } from '@playwright/test'
import { test, expect } from '../observe'
import { packets } from '../../content/trial'
import { duration, order, questions, readTrial, trialKey, writtenCount } from '../../src/trial/engine'
import type { Profile } from '../../src/lib/profile'
import { repairKey, repairPath, repairSummary } from '../../src/trial/repair'

const packet = packets.find((p) => p.id === 'museum')!
const qs = questions(packet)
const key = trialKey(packet.id)
const profile = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}') as Profile)
const saved = async (page: Page) => readTrial(readRecord(await profile(page), key))!
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const choices = (page: Page) => page.getByRole('group', { name: '本题选项' }).getByRole('button')
const labels = (page: Page) => choices(page).locator('span:nth-child(2)')

async function start(page: Page) {
  await page.locator('.trial-entry').filter({ hasText: packet.name }).click()
  await expect(page.locator('.trial-sheet h1')).toHaveText(packet.name)
  await button(page, '开始笔试').click()
  await expect(page.getByRole('timer')).toBeVisible()
}

async function pick(page: Page, i: number, right = true) {
  const q = qs[i]
  const value = right ? q.correct : (q.correct + 1) % q.options.length
  const state = (await saved(page)).current
  expect(state.index).toBe(i)
  const displayed = order(q, state.seed, i)
  const hidden = q.kind === '応答' && !state.shown[q.group]
  if (hidden) {
    await expect(choices(page)).toHaveText(q.options.map((_, n) => String(n + 1)))
    for (const line of q.options) await expect(page.locator('.trial-sheet')).not.toContainText(line)
  } else await expect(labels(page)).toHaveText(displayed.map((n) => q.options[n]))
  const target = choices(page).nth(displayed.indexOf(value))
  await target.click()
  await expect(target).toHaveAttribute('aria-pressed', 'true')
  expect((await saved(page)).current.marks[i]).toBe(value)
  await expect(page.locator('.trial-analysis')).toHaveCount(0)
  return displayed.some((v, n) => v !== n)
}

async function submit(page: Page, part: '结束笔试' | '提交短卷', missing: number) {
  await button(page, part).click()
  const dialog = page.getByRole('dialog', { name: part })
  await expect(dialog).toContainText(missing ? missing + ' 题未答' : '本部分已全部作答')
  await button(page, '确认提交').click()
  await expect(dialog).toHaveCount(0)
}

async function speedUpAudio(page: Page) {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.playbackRate = 8
      this.addEventListener(
        'playing',
        () => {
          if (this.currentSrc.startsWith('blob:'))
            document.body.dataset.clips = String(Number(document.body.dataset.clips || 0) + 1)
        },
        { once: true },
      )
      return play.call(this)
    }
  })
}

test('独立短卷 · 未交卷可恢复选项和标记，离开页面后笔试仍按原时限收卷', async ({ page }) => {
  await page.clock.install()
  await page.goto('/#exam')
  await page.getByRole('button', { name: /N1 独立短卷/ }).click()
  await expect(page.locator('.trial-entry')).toHaveCount(packets.length)
  await start(page)
  await pick(page, 0)
  await button(page, '标记').click()
  await expect(button(page, '取消标记')).toHaveAttribute('aria-pressed', 'true')
  const before = await saved(page)
  const original = await labels(page).allTextContents()
  await button(page, '结束笔试').click()
  await expect(page.getByRole('dialog')).toContainText('13 题未答')
  await button(page, '回去检查').click()
  await page.reload()
  await expect(labels(page)).toHaveText(original)
  await expect(choices(page).filter({ hasText: qs[0].options[qs[0].correct] })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(await saved(page)).toEqual(before)
  await page.locator('.trial-row button').first().click()
  await expect(page.getByRole('dialog').locator('.trial-numbers button')).toHaveCount(writtenCount)
  await expect(button(page, '第 1 题，已答，已标记')).toHaveAttribute('aria-current', 'step')
  await button(page, '第 9 题，未答').click()
  await expect(page.locator('.trial-ask')).toHaveText(qs[8].ask)
  await pick(page, 8)
  await button(page, '保存并返回').click()
  const entry = page.locator('.trial-entry').filter({ hasText: packet.name })
  await expect(entry).toContainText('首次作答（已答 2/20 题）')
  await expect(page.locator('.trial-recap')).toHaveCount(0)
  await page.clock.fastForward(duration + 5000)
  await entry.click()
  await expect(page.getByRole('heading', { name: '笔试时间到' })).toBeVisible()
  const paused = await saved(page)
  expect(paused.current.timedOut).toBe(true)
  expect(paused.current.writtenAt).toBe(before.current.begin + duration)
  expect(paused.current.marks.filter((n) => n >= 0)).toHaveLength(2)
  expect(paused.first).toBeUndefined()
  await page.reload()
  await expect(page.locator('.trial-sheet')).toContainText('笔试已答 2/14 题')
  await button(page, '开始听力').click()
  await expect(button(page, '上一题')).toBeDisabled()
  await page.locator('.trial-row button').first().click()
  await expect(page.getByRole('dialog').locator('.trial-numbers button')).toHaveCount(
    packet.listening.length,
  )
  await expect(button(page, '第 1 题，已答，已标记')).toHaveCount(0)
})

test('独立短卷 · 实际听答、重听和文字辅助分别计分，重练后仍可查首卷解析', async ({ page }) => {
  test.setTimeout(75000)
  await speedUpAudio(page)
  await page.goto('/#trial')
  await start(page)
  let shuffled = false
  for (let i = 0; i < writtenCount; i++) {
    await expect(page.locator('.trial-sheet h2')).toContainText('第 ' + (i + 1) + ' 题')
    await expect(page.locator('.trial-ask')).toHaveText(qs[i].ask)
    const changed = await pick(page, i, i > 0)
    shuffled ||= changed
    if (i + 1 < writtenCount) await button(page, '下一题').click()
  }
  expect(shuffled).toBe(true)
  await submit(page, '结束笔试', 0)
  await expect(page.locator('.trial-sheet')).toContainText('笔试已交卷')
  await button(page, '开始听力').click()
  const firstResponse = packet.listening.findIndex((q) => q.kind === '応答')
  let recordings = 0
  const sheet = page.locator('.trial-sheet')
  for (const [n, q] of packet.listening.entries()) {
    const i = n + writtenCount
    await expect(page.locator('.trial-row button').first()).toHaveText('听力　第 ' + (i + 1) + '/20 题')
    await expect(sheet.locator('h2')).toContainText('第 ' + (n + 1) + '/6 段')
    await expect(sheet.locator('h2')).toContainText(q.kind)
    await expect(choices(page).first()).toBeDisabled()
    await expect(sheet.locator('.trial-passage,.trial-ask')).toHaveCount(0)
    if (q.kind === '応答') await expect(labels(page)).toHaveCount(0)
    if (n < 2 || n === firstResponse) {
      await button(page, '听录音').click()
      await expect(page.locator('body')).toHaveAttribute('data-clips', String(++recordings))
      await expect(choices(page).first()).toBeEnabled({ timeout: 15000 })
      await expect(sheet.getByRole('status')).toContainText('已听完一遍')
      expect((await saved(page)).current.heard[n]).toBe(true)
      if (n === 1) {
        await button(page, '重听录音').click()
        await expect(page.locator('body')).toHaveAttribute('data-clips', String(++recordings))
        await expect(sheet.getByRole('status')).toContainText('已使用辅助')
        await expect(choices(page).first()).toBeEnabled({ timeout: 15000 })
        expect((await saved(page)).current.played[n]).toBe(2)
      }
    } else {
      await sheet.getByRole('button', { name: /看文字稿/ }).click()
      await expect(sheet.getByRole('status')).toContainText('已使用辅助')
      await expect(sheet.locator('.trial-passage')).toContainText(q.script[0][1])
      await expect(sheet.locator('.trial-ask')).toHaveText(q.ask)
      expect((await saved(page)).current.shown[n]).toBe(true)
    }
    await pick(page, i)
    if (n + 1 < packet.listening.length) await button(page, '下一题').click()
  }
  await submit(page, '提交短卷', 0)
  const recap = page.locator('.trial-recap')
  await expect(page.locator('.trial h1')).toHaveText('答对 19/20 题')
  await expect(recap.locator('strong')).toHaveText(['7/8', '6/6', '2/6'])
  await expect(recap).toContainText('只听一遍、未看原文，答对 2/6 题')
  await expect(recap.locator('summary')).toHaveText('听一遍 2，重听 1，看稿 3，未答 0')
  await expect(page.locator('.trial header')).toContainText('重听或看稿后答对 4 题')
  await expect(page.locator('.trial-analysis')).toHaveCount(0)
  await button(page, '查看答案与解析').click()
  await expect(sheet.locator('.feedback')).toHaveText(qs[0].why)
  await expect(sheet.locator('li.good')).toContainText(qs[0].options[qs[0].correct])
  await expect(sheet.locator('li.warning')).toContainText('我的选择')
  const first = await saved(page)
  expect(first.firstStats?.assistedCount).toBe(4)
  expect(first.firstStats?.sections).toEqual([7, 6, 6])
  expect(first.firstStats?.independent).toBe(2)
  expect(first.first).toEqual(first.current)
  await button(page, '查看全部').click()
  const index = writtenCount + firstResponse
  await button(page, '第 ' + (index + 1) + ' 题，答对').click()
  await expect(sheet).toContainText('只听一遍')
  await expect(sheet.locator('.trial-passage')).toContainText(qs[index].tape!.script[0][1])
  await expect(sheet.locator('.feedback')).toHaveText(qs[index].why)
  for (const [j, option] of qs[index].options.entries())
    await expect(sheet.locator('li').nth(j)).toContainText(option)
  await button(page, '第 16 题，答对').click()
  await expect(sheet).toContainText('已用辅助')
  await button(page, '重做短卷').click()
  await button(page, '开始重练').click()
  await expect(page.getByRole('timer')).toBeVisible()
  await pick(page, 0)
  await submit(page, '结束笔试', 13)
  await button(page, '开始听力').click()
  await submit(page, '提交短卷', 6)
  await expect(page.locator('.trial h1')).toHaveText('答对 1/20 题')
  await page.reload()
  await button(page, '查看首次成绩').click()
  await expect(page.locator('.trial h1')).toHaveText('答对 19/20 题')
  await button(page, '查看答案与解析').click()
  await expect(sheet.locator('li.warning')).toContainText('我的选择')
  const repeated = await saved(page)
  expect(repeated.rounds).toBe(2)
  expect(repeated.first).toEqual(first.first)
  expect(repeated.firstStats).toEqual(first.firstStats)
  await button(page, '查看本次成绩').click()
  await expect(page.locator('.trial h1')).toHaveText('答对 1/20 题')
  await button(page, '全部短卷').click()
  await expect(recap).toContainText('首次成绩（1 套）')
  await expect(recap.locator('strong')).toHaveText(['7/8', '6/6', '2/6'])
  await expect(recap.locator('summary')).toHaveText('听一遍 2，重听 1，看稿 3，未答 0')
  await expect(page.getByRole('button', { name: /订正《科学馆开放日》/ })).toContainText('（剩 5 题）')
  await expect(page.locator('.trial-entry').filter({ hasText: packet.name })).toContainText('已交卷 2 次')
})

test('首卷订正 · 盲做三题，错后核对证据，听力按原顺序播放且不改交卷记录', async ({ page }) => {
  await speedUpAudio(page)
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto('/#trial')
  await start(page)
  await pick(page, 0, false)
  await submit(page, '结束笔试', writtenCount - 1)
  await button(page, '开始听力').click()
  const spoken = qs.findIndex((q) => q.kind === '応答')
  await page.locator('.trial-row button').first().click()
  await button(page, '第 ' + (spoken + 1) + ' 题，未答').click()
  await expect(page.locator('.trial-sheet h2')).toContainText('応答')
  await page.getByRole('button', { name: /看文字稿/ }).click()
  await expect(labels(page)).toHaveCount(4)
  await pick(page, spoken, false)
  await submit(page, '提交短卷', 5)
  await expect(page.locator('.trial h1')).toHaveText('答对 0/20 题')
  await expect(page.locator('.trial-recap summary')).toHaveText('听一遍 0，重听 0，看稿 1，未答 5')
  const original = await profile(page)
  expect(repairSummary(original, packet.id)).toEqual({ total: 20, fixed: 0, pending: 20 })
  await page.getByRole('button', { name: /订正首次答卷/ }).click()
  await expect(page).toHaveURL(new RegExp('#' + repairPath(packet.id) + '$'))
  const sheet = page.locator('.trial-repair .trial-sheet')
  await expect(sheet).toContainText('本组第 1/3 题')
  await expect(sheet).not.toContainText(qs[0].why)
  const answer = async (i: number, correct = true) => {
    const q = qs[i]
    await expect(labels(page)).toHaveCount(4)
    const target = q.options[correct ? q.correct : (q.correct + 1) % 4]
    const pos = (await labels(page).allTextContents()).indexOf(target)
    expect(pos).toBeGreaterThanOrEqual(0)
    await choices(page).nth(pos).click()
    await expect(sheet.getByRole('status')).toContainText(q.why)
  }
  await answer(0, false)
  await expect(sheet.getByLabel('正确答案')).toHaveCount(1)
  await expect(sheet.getByLabel('误选')).toHaveCount(1)
  await page.reload()
  await expect(sheet.getByRole('status')).toContainText(qs[0].why)
  await button(page, '收起答案重做').click()
  await expect(sheet.getByRole('status')).toHaveCount(0)
  await answer(0)
  await button(page, '下一题').click()
  await expect(sheet.locator('.trial-ask')).toHaveText(qs[8].ask)
  await answer(8)
  await button(page, '下一题').click()
  await expect(sheet).toContainText('本组第 3/3 题')
  const q = qs[spoken]
  for (const pass of [1, 2]) {
    await expect(choices(page)).toHaveText(['1', '2', '3', '4'])
    await expect(choices(page).first()).toBeDisabled()
    await expect(sheet).not.toContainText(q.tape!.script[0][1])
    await expect(sheet).not.toContainText(q.why)
    await button(page, '听录音').click()
    await expect(page.locator('body')).toHaveAttribute('data-clips', String(pass))
    await expect(choices(page).first()).toBeEnabled({ timeout: 12000 })
    await expect(choices(page)).toHaveText(['1', '2', '3', '4'])
    await choices(page)
      .nth(pass === 1 ? (q.correct + 1) % 4 : q.correct)
      .click()
    await expect(sheet.getByRole('status')).toContainText(q.why)
    await expect(labels(page)).toHaveText(q.options)
    if (pass === 1) {
      await sheet.locator('summary').click()
      await expect(sheet.locator('.trial-passage')).toContainText(q.tape!.script[0][1])
      await button(page, '收起答案再听').click()
    }
  }
  await button(page, '结束本组').click()
  await expect(sheet).toContainText('本组已完成')
  const after = await profile(page)
  expect(readRecord(after, key)).toEqual(readRecord(original, key))
  expect(readRecord(after, repairKey(packet.id))).toBeTruthy()
  expect(after.log).toEqual(original.log)
  expect(repairSummary(after, packet.id)).toEqual({ total: 20, fixed: 3, pending: 17 })
  await button(page, '再练 3 题').click()
  await expect(sheet).toContainText('本组第 1/3 题')
  await page.reload()
  await expect(page.locator('.trial-repair header')).toContainText('已订正 3/20 题')
  await button(page, '回到短卷').click()
  await expect(page.locator('.trial h1')).toHaveText('答对 0/20 题')
  await expect(page.locator('.trial-recap')).toContainText('（剩 17 题）')
})

test('独立短卷 · 中途停止不能作答，断网重开能听完缓存录音并保留重听标记', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await speedUpAudio(page)
  await page.goto('/#trial')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await start(page)
  await submit(page, '结束笔试', writtenCount)
  await button(page, '开始听力').click()
  await button(page, '听录音').click()
  await expect(page.locator('body')).toHaveAttribute('data-clips', '1')
  await button(page, '停止播放').click()
  const status = page.locator('.trial-sheet').getByRole('status')
  await expect(status).toContainText('上次没听完')
  await expect(choices(page).first()).toBeDisabled()
  const stopped = (await saved(page)).current
  expect(stopped.played[0]).toBe(1)
  expect(stopped.heard[0]).toBe(false)
  await context.setOffline(true)
  try {
    await page.reload()
    await expect(status).toContainText('上次没听完')
    await expect(choices(page).first()).toBeDisabled()
    expect((await saved(page)).current).toEqual(stopped)
    await button(page, '重听录音').click()
    await expect(page.locator('body')).toHaveAttribute('data-clips', '1')
    await expect(status).toContainText('已使用辅助')
    await expect(choices(page).first()).toBeEnabled({ timeout: 15000 })
    await pick(page, writtenCount)
    await submit(page, '提交短卷', packet.listening.length - 1)
    await expect(page.locator('.trial h1')).toHaveText('答对 1/20 题')
    const record = await saved(page)
    expect(record.first?.played[0]).toBe(2)
    expect(record.first?.heard[0]).toBe(true)
    expect(record.firstStats?.independent).toBe(0)
    expect(record.firstStats?.assistedCount).toBe(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  } finally {
    await context.setOffline(false)
  }
})

test('东京主线与加练单独保存，断网冷启动也能试音和听短卷', async ({ page, context }) => {
  test.setTimeout(85000)
  await speedUpAudio(page)
  await page.goto('/#journal')
  await expect(page.locator('.status-dot')).toHaveClass(/ready/)
  await button(page, '更多').tap()
  await page.getByRole('button', { name: /离线课件/ }).tap()
  await page.getByLabel('下载范围').selectOption('4')
  await button(page, '下载东京课件与音频').tap()
  await expect(button(page, '东京音频已存好')).toBeDisabled({ timeout: 50000 })
  await button(page, '关闭').tap()
  await context.setOffline(true)
  try {
    await page.goto('/#trial/museum')
    await page.reload()
    await button(page, '开始笔试').tap()
    await submit(page, '结束笔试', 14)
    await button(page, '试音').tap()
    await expect(page.locator('body')).toHaveAttribute('data-clips', '1')
    await button(page, '开始听力').tap()
    await expect(page.locator('.trial-sheet')).toBeVisible()
    await button(page, '听录音').tap()
    await expect(page.locator('body')).toHaveAttribute('data-clips', '2')
  } finally {
    await context.setOffline(false)
  }
})

test('只存一套短卷，断网重开可试音、完成六道听力并保留首卷', async ({ page, context }) => {
  test.setTimeout(60000)
  await speedUpAudio(page)
  const requests = new Set<string>()
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname
    if (path.startsWith('/voice/')) requests.add(path)
  })
  await page.goto('/#trial/museum')
  await expect(page.locator('.status-dot.ready')).toBeAttached()
  await expect(page.locator('.trial-sheet')).toContainText('含试音和 6 段分角色合成录音')
  expect(requests.size).toBe(0)
  await button(page, '保存试卷和录音').tap()
  await expect(button(page, '试卷和录音已保存')).toBeDisabled({ timeout: 20000 })
  expect([...requests].filter((path) => path.endsWith('.pack'))).toHaveLength(7)
  expect([...requests].some((path) => path.endsWith('.mp3'))).toBe(false)
  expect(readRecord(await profile(page), key)).toBeUndefined()
  await context.setOffline(true)
  try {
    await page.reload()
    await expect(button(page, '试卷和录音已保存')).toBeDisabled()
    await button(page, '开始笔试').tap()
    await submit(page, '结束笔试', writtenCount)
    await expect(button(page, '试卷和录音已保存')).toBeDisabled()
    await button(page, '试音').tap()
    await expect(page.locator('body')).toHaveAttribute('data-clips', '1')
    await button(page, '开始听力').tap()
    for (let n = 0; n < packet.listening.length; n++) {
      await button(page, '听录音').tap()
      await expect(choices(page).first()).toBeEnabled({ timeout: 12000 })
      await pick(page, n + writtenCount)
      if (n + 1 < packet.listening.length) await button(page, '下一题').tap()
    }
    await expect(page.locator('body')).toHaveAttribute('data-clips', '7')
    await submit(page, '提交短卷', 0)
    await expect.poll(async () => (await saved(page)).first?.heard.filter(Boolean).length).toBe(6)
    await page.reload()
    await expect(page.locator('.trial h1')).toHaveText('答对 6/20 题')
    await button(page, '查看答案与解析').tap()
    await expect(page.locator('.trial-analysis')).toBeVisible()
    await expect(page.locator('.trial-analysis li.good')).toContainText(qs[0].options[qs[0].correct])
    expect((await saved(page)).first?.marks.slice(writtenCount)).toEqual(
      qs.slice(writtenCount).map((q) => q.correct),
    )
  } finally {
    await context.setOffline(false)
  }
})
