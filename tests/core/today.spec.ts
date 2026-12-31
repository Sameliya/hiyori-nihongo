import { readRecord } from '../../src/lib/domains'
import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from '../observe'
import { returnsFor } from '../../content/journey'
import { papers } from '../../content/press'
import { buildMailbags } from '../../scripts/mailbags'
import { buildCabinets } from '../../scripts/typecase'
import { memoryKey, readStamps } from '../../src/adventure/memory'
import { sessionKey, start } from '../../src/adventure/session'
import {
  changeDuty,
  credit,
  dutyKey,
  readDuty,
  type Assignment,
  type DutyAction,
} from '../../src/duty/record'
import { wordId } from '../../src/lib/course'
import { currentXp, enqueue, fresh, wordCue, type Profile } from '../../src/lib/profile'
import { slips } from '../../src/pilot/slips'
import { week } from '../../src/pilot/transfer'
import { officeKey, readOffice } from '../../src/postoffice/game'
import { editIssue, issueKey, readIssue } from '../../src/press/desk'
import { beginToday } from '../../src/today/plan'
import { drawerKey, loadCase, promptAt, work, type TypeAction } from '../../src/typecase/case'

test.use({ isMobile: true, hasTouch: true, screenshot: 'off', viewport: { width: 320, height: 568 } })
const now = Date.UTC(2028, 0, 15, 5)
const yesterday = now - 86400000
const read = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap()
const done = (page: Page) => expect(page.getByRole('heading', { name: '今日复习已完成' })).toBeVisible()
const fit = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)

async function load(page: Page, p: Profile) {
  await page.context().clock.setFixedTime(now)
  await page.addInitScript((prior: Profile) => {
    if (!localStorage.getItem('hiyori.v1')) localStorage.setItem('hiyori.v1', JSON.stringify(prior))
  }, p)
  await page.goto('/#today')
  await expect(page.locator('.status-dot.ready')).toBeAttached()
}

function visited(p: Profile, at: number) {
  const s = start(149)
  s.history = Array.from({ length: 4 }, () => ({ ...s.current, solved: true, last: '已收到' }))
  s.firstRun = s.history.slice()
  s.firstAt = s.updated = at
  s.cleared = 1
  p.drafts[sessionKey({ day: 3, title: '', task: '', steps: 4 })] = JSON.stringify(s)
}

test('第一课入队后离线翻卡、刷新和收好，今天不再强制添加其他卡', async ({ page, context }) => {
  await context.clock.setFixedTime(now)
  await page.goto('/#today')
  await expect(page.locator('.status-dot.ready')).toBeAttached()
  await expect(page.locator('.today-head small')).toHaveText(
    new Date(now).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }),
  )
  await expect(page.locator('.today-empty')).toHaveText('暂时没有要复习的内容')
  await tap(page, '从第 1 站出发')
  await page.locator('.learn-continue').tap()
  await expect(page).toHaveURL(/#adventure\/1$/)
  // The first save is created after the profile lock is granted.
  await expect.poll(async () => Object.keys((await read(page)).cards ?? {}).length).toBe(7)
  await page.goto('/#journal')
  await page.locator('.today-link').tap()
  await expect(page).toHaveURL(/#today$/)
  await expect(page.locator('.today-list')).toContainText('复习 3 张卡')
  await fit(page)
  expect((await read(page)).today).toBeUndefined()
  await tap(page, '开始复习')
  await expect(page.locator('.today-flash')).toContainText('第 1/3 张')
  const prior = await read(page)
  const task = prior.today!.tasks[0]
  expect(task.kind).toBe('cards')
  if (task.kind !== 'cards') throw Error('本次应为词卡')
  await context.setOffline(true)
  try {
    for (const [i, ref] of task.cards.entries()) {
      await expect(page.locator('.today-flash h2')).toHaveText(prior.cards[ref.id].front)
      await tap(page, '显示答案')
      await expect(page.locator('.today-answer')).toContainText(prior.cards[ref.id].back)
      await fit(page)
      await page
        .locator('.today-grade button')
        .filter({ hasText: i ? '记住' : '忘记' })
        .tap()
      await expect.poll(async () => (await read(page)).cards[ref.id].memory.reps).toBe(1)
      if (i === 0) await page.reload()
    }
    await done(page)
    await context.clock.setFixedTime(now + 120000)
    await page.reload()
    await done(page)
    const saved = await read(page)
    expect(saved.log.filter((e) => e.kind === '温习').map((e) => e.good)).toEqual([false, true, true])
    expect(currentXp(saved) - currentXp(prior)).toBe(6)
    expect(saved.steps).toEqual(prior.steps)
    expect(saved.scores).toEqual([])
    expect(Object.values(saved.cards).filter((c) => c.memory.reps > 0)).toHaveLength(3)
    await context.clock.setFixedTime(now + 86400000)
    await page.reload()
    await expect(page.getByRole('button', { name: '开始复习' })).toBeVisible()
  } finally {
    await context.setOffline(false)
  }
})

function handoff(p: Profile) {
  const q = JSON.parse(readFileSync('content/duty/hakata.json', 'utf8')) as Assignment
  const send = (stage: 0 | 1, ...actions: DutyAction[]) => {
    for (const action of actions)
      expect(changeDuty(p, q, stage, readRecord(p, dutyKey(q.id)), action, yesterday)).toBe(true)
  }
  send(
    0,
    { kind: 'begin', seed: 41 },
    { kind: 'transcript' },
    { kind: 'choose', index: q.call.correct },
    { kind: 'submit' },
    { kind: 'close' },
  )
  send(
    1,
    ...q.desk.proof.map((index) => ({ kind: 'clip' as const, index })),
    { kind: 'choose', index: q.desk.correct },
    { kind: 'submit' },
    { kind: 'close' },
  )
  return q
}

test('已有清单在断网时跳过未缓存的回电，定点回访不跳相册，联网后接续回电', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const p = fresh()
  visited(p, yesterday)
  const q = handoff(p)
  expect(beginToday(p, now)).toBe(true)
  expect(p.today!.tasks.map((t) => t.kind)).toEqual(['duty', 'recall'])
  await context.clock.setFixedTime(now)
  await page.addInitScript((before) => {
    if (!localStorage.getItem('hiyori.v1')) localStorage.setItem('hiyori.v1', JSON.stringify(before))
  }, p)
  await page.goto('/#lesson/3/0')
  await expect(page.locator('.grammar-block')).toBeVisible()
  await expect(page.locator('.status-dot.ready')).toBeAttached()
  await context.setOffline(true)
  try {
    await page.goto('/#today')
    // Finish selecting the locally available task before testing cold resume.
    await expect(page.locator('.visit-choices')).toBeVisible()
    await page.reload()
    const choice = returnsFor(3)[0].accept[0]
    await page.locator('.visit-choices').getByRole('button', { name: choice, exact: true }).tap()
    await expect(page.locator('.visit-feedback')).toContainText('首次答对')
    await page.reload()
    await tap(page, '收进手帐')
    await expect(page.locator('.today-offline')).toBeVisible()
    await expect(page.locator('.today-list')).toContainText('待联网')
    await expect(page).toHaveURL(/#today$/)
  } finally {
    await context.setOffline(false)
  }
  await expect(page.locator('.today-work .duty-fill')).toBeVisible()
  await tap(page, '看原文')
  const input = page.getByLabel('交接簿填空')
  await input.fill(q.later.accept[0])
  await expect(input).toHaveValue(q.later.accept[0])
  await tap(page, '写进交接簿')
  await tap(page, '收下回信')
  await done(page)
  const saved = await read(page)
  const result = readDuty(readRecord(saved, dutyKey(q.id)), q)
  expect(result?.cards[2].first?.right).toBe(true)
  expect(credit(result?.cards[2])).toBe(false)
  expect(readStamps(readRecord(saved, memoryKey(3)))[0]).toMatchObject({ closed: true, firstHit: true })
  expect(saved.steps).toEqual({})
  expect(saved.scores).toEqual([])
  expect(saved.cards).toEqual({})
  await fit(page)
})

test('进入今日回投直接从写读音开始，词袋与同一张卡不会双重计分', async ({ page }) => {
  const p = fresh()
  const bag = buildMailbags()[0]
  const w = bag.words.find((w) => /[一-龯々]/u.test(w.term))!
  const id = wordId(w)
  const key = officeKey(1)
  p.drafts[key] = JSON.stringify({
    sets: 1,
    ledger: { [id]: { visits: 1, first: true, mistakes: 0, retained: 0, at: yesterday } },
  })
  const cue = wordCue(w, 1)
  enqueue(p, cue, yesterday)
  await load(page, p)
  await expect(page.locator('.today-list li')).toHaveCount(1)
  await tap(page, '开始复习')
  await expect(page.locator('.address-note strong')).toHaveText(w.term)
  await expect(page.locator('.delivery-preview')).toHaveCount(0)
  await page.getByLabel('填写假名').fill(w.reading)
  await tap(page, '核对')
  await tap(page, '开始听词投信')
  // Check that the second pass is committed before restarting the page.
  const words = page.locator('.office-rack button')
  await expect(words).toHaveCount(3)
  const midway = readOffice(readRecord(await read(page), key), bag)?.round
  expect(midway?.results).toHaveLength(1)
  expect(midway?.mode).toBe('return')
  await page.reload()
  await expect(words).toHaveCount(3)
  expect(readOffice(readRecord(await read(page), key), bag)?.round).toEqual(midway)
  await tap(page, '看假名')
  await page
    .locator('.office-rack button')
    .filter({ has: page.getByText(w.term, { exact: true }) })
    .tap()
  await tap(page, '发车')
  await done(page)
  const saved = await read(page)
  expect(readOffice(readRecord(saved, key), bag)?.ledger[id]).toMatchObject({ visits: 2, retained: 0 })
  expect(saved.cards[cue.id].memory.reps).toBe(0)
  expect(saved.log.map((e) => e.id)).toEqual(['office:1:2'])
})

test('当天主动换到小报，重载后留在所选页，读完三封后接着写整盘读音', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const p = fresh()
  const issue = papers[0]
  const key = issueKey(issue.day)
  for (const n of issue.notes.keys()) {
    for (const action of [{ type: 'answer', value: 0 }, { type: 'advance' }] as const)
      expect(editIssue(p, issue, readRecord(p, key), 'proof', n, action, yesterday)).toBe(true)
  }
  const tray = buildCabinets()[0].trays[0]
  const drawer = drawerKey(tray.day, tray.index)
  const type = (action: TypeAction) => {
    expect(work(p, tray, readRecord(p, drawer), action, yesterday - 1)).toBe(true)
    return loadCase(readRecord(p, drawer), tray)!
  }
  let r = type({ type: 'begin', seed: 350 })
  for (const _ of tray.sorts) {
    type({ type: 'set', value: promptAt(tray, r).glyph })
    r = type({ type: 'keep' })
  }
  await load(page, p)
  await tap(page, '开始复习')
  await expect(page.locator('.today-work #spelling')).toBeVisible()
  await tap(page, '今日清单')
  await page
    .locator('.today-list')
    .getByRole('button', { name: /读小报回信/ })
    .tap()
  await expect(page.locator('.press-quote')).toContainText(issue.notes[0].news[0])
  await page.reload()
  for (const [n, item] of issue.notes.entries()) {
    await expect(page.locator('.press-quote')).toContainText(item.news[0])
    await page.locator('.press-choices').getByText(item.news[1], { exact: true }).tap()
    await tap(page, n === 2 ? '收好回信' : '下一封信')
  }
  for (let i = 0; i < 4; i++) {
    const s = loadCase(readRecord(await read(page), drawer), tray)!
    const w = promptAt(tray, s).word
    await page.locator('.today-work #spelling').fill(w.reading)
    await tap(page, '核对读音')
    await tap(page, i === 3 ? '收好字盘' : '下一枚')
    await expect
      .poll(async () => loadCase(readRecord(await read(page), drawer))?.completed.length)
      .toBe(5 + i)
  }
  await done(page)
  const saved = await read(page)
  expect(readIssue(readRecord(saved, key)).news.done).toHaveLength(3)
  expect(
    loadCase(readRecord(saved, drawer), tray)
      ?.completed.slice(4)
      .every((it) => it.firstHit),
  ).toBe(true)
  expect(saved.scores).toEqual([])
  await fit(page)
})

test('七天纸条排在一般任务前面，读过后能回看且未直接完成当天回访', async ({ page }) => {
  const p = fresh()
  visited(p, now - week)
  await load(page, p)
  const slip = slips.find((s) => s.day === 3)!
  const note = page.locator('.today-paper .slip-link')
  await expect(note).toBeVisible()
  expect(
    await note.evaluate(
      (el) =>
        !!(
          el.compareDocumentPosition(document.querySelector('.today-list')!) &
          Node.DOCUMENT_POSITION_FOLLOWING
        ),
    ),
  ).toBe(true)
  await note.tap()
  await tap(page, '打开纸条')
  await page
    .locator('.slip-picks')
    .getByText(slip.choices[slip.key].replace(' · ', '，'), { exact: true })
    .tap()
  await tap(page, '确认答复')
  await page.locator('.slip-result').getByRole('button', { name: '回到今日复习' }).tap()
  await tap(page, '读过的纸条')
  await expect(page.locator('.slip-book')).toContainText(slip.setting)
  const saved = await read(page)
  expect(saved.transfer?.['3'].first?.pick).toBe(slip.key)
  expect(saved.today).toBeUndefined()
  expect(readRecord(saved, memoryKey(3))).toBeUndefined()
  expect(currentXp(saved)).toBe(0)
})

test('在线标志先恢复、课件却仍不可用时，重试次数有界且保留回电首答机会', async ({ page, context }) => {
  const p = fresh()
  const q = handoff(p)
  expect(beginToday(p, now)).toBe(true)
  await context.clock.setFixedTime(now)
  await page.addInitScript((before) => {
    if (!localStorage.getItem('hiyori.v1')) localStorage.setItem('hiyori.v1', JSON.stringify(before))
  }, p)
  await page.goto('/#lesson/3/0')
  await expect(page.locator('.grammar-block')).toBeVisible()
  await expect(page.locator('.status-dot.ready')).toBeAttached()
  await context.setOffline(true)
  let requests
  try {
    await page.waitForFunction(() => !navigator.onLine)
    await page.goto('/#today')
    await expect(page.locator('.today-offline')).toBeVisible()
    // Deterministically delay this single data file beyond the automatic
    // retries. The retry button must then fetch the actual production data.
    requests = await page.evaluateHandle(() => {
      const actual = window.fetch.bind(window)
      let n = 0
      window.fetch = (...args) => {
        const url = args[0] instanceof Request ? args[0].url : String(args[0])
        if (/\/data\/duty-hakata-[\da-f]+\.json$/.test(url) && ++n <= 3)
          return Promise.resolve(new Response('Offline', { status: 503 }))
        return actual(...args)
      }
      return () => n
    })
  } finally {
    await context.setOffline(false)
  }
  await expect(page.getByRole('button', { name: '重新加载课件' })).toBeVisible()
  expect(await requests.evaluate((number) => number())).toBe(3)
  await expect(page.locator('.load-failure')).toHaveCount(0)
  const before = await read(page)
  expect(before.today).toEqual(p.today)
  expect(readRecord(before, dutyKey(q.id))).toEqual(readRecord(p, dutyKey(q.id)))
  await tap(page, '重新加载课件')
  await expect(page.locator('.today-work .duty-fill')).toBeVisible()
  await tap(page, '看原文')
  await expect(page.locator('.duty-transcript')).toContainText(q.later.script[0])
  expect((await read(page)).scores).toEqual([])
})
