import { readFileSync } from 'node:fs'
import { readRecord } from '../../src/lib/domains'
import {
  changeDuty,
  dutyKey,
  type Assignment,
  type DutyIndex,
  type DutyAction,
} from '../../src/duty/record'
import type { Page } from '@playwright/test'
import { expect, test } from '../observe'
import { papers } from '../../content/press'
import { buildMailbags } from '../../scripts/mailbags'
import { currentXp, enqueue, fresh, wordCue, reviewCard, type Profile } from '../../src/lib/profile'
import { reconcileKnowledge } from '../../src/knowledge/engine'
import { knowledgePath } from '../../src/knowledge/mastery'
import { articleTopic, flashKey, topicKey, knowledgeKey } from '../../src/knowledge/schedule'
import { editIssue, issueKey, type PrintAction } from '../../src/press/desk'

test.use({ isMobile: true, hasTouch: true, screenshot: 'off', viewport: { width: 320, height: 568 } })
const day = 86_400_000
const now = Date.UTC(2028, 0, 15, 5)
const read = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap()
const fit = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
async function start(page: Page, p: Profile) {
  await page.context().clock.setFixedTime(now)
  await page.addInitScript((prior: Profile) => {
    if (!localStorage.getItem('hiyori.v1')) localStorage.setItem('hiyori.v1', JSON.stringify(prior))
  }, p)
  await page.goto('/#today')
  await expect(page.locator('.status-dot.ready')).toBeAttached()
}
test('手机上忘记的词从能力档案重新拼写，跨页共享调度，保留首错且不重复发分', async ({
  page,
  context,
}) => {
  const p = fresh()
  const w = buildMailbags()[0].words.find((w) => /[\p{Script=Han}]/u.test(w.term))!
  const cue = wordCue(w, 1)
  enqueue(p, cue, now)
  const key = flashKey(p.cards[cue.id])!
  await start(page, p)
  await tap(page, '开始复习')
  await tap(page, '显示答案')
  await page.locator('.today-grade button').filter({ hasText: '忘记' }).tap()
  await expect(page.getByRole('heading', { name: '今日复习已完成' })).toBeVisible()
  await expect.poll(async () => (await read(page)).knowledge?.nodes[key]?.misses).toBe(1)
  await context.clock.setFixedTime(now + 2 * 60_000)
  await page.reload()
  await page.locator('.header-actions .streak').tap()
  const panel = page.getByRole('region', { name: '知识点复习' })
  await expect(panel.getByRole('button', { name: '薄弱 1' })).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.locator('.knowledge-line')).toContainText(w.term)
  await expect(panel.locator('.knowledge-line .is-weak')).toHaveText('可复习')
  await fit(page)
  await panel.locator('.knowledge-line').tap()
  await expect(page).toHaveURL(/#today\/knowledge\//)
  await expect(page.locator('.knowledge-proof')).toContainText('首次答错')
  await page.getByLabel('写下答案').fill(w.reading)
  await tap(page, '核对答案')
  await expect(page.getByRole('heading', { name: '答对了' })).toBeVisible()
  const saved = await read(page)
  expect(saved.knowledge?.nodes[key]).toMatchObject({
    first: 'miss',
    last: 'correct',
    weak: false,
    misses: 1,
    correct: 1,
    memory: { reps: 2 },
  })
  expect(saved.cards[cue.id].memory.reps).toBe(1)
  expect(saved.log.filter((entry) => entry.kind === '温习')).toHaveLength(1)
  expect(currentXp(saved)).toBe(0)
  await fit(page)
  await page.reload()
  await expect(page.locator('.knowledge-proof')).toContainText('独立答对 1 次')
  await expect(page.locator('.knowledge-proof')).toContainText(
    /下次复习 \d{1,2}月\d{1,2}日\s+\d{2}:\d{2}/,
  )
  await expect(page.getByLabel('写下答案')).toHaveCount(0)
  await tap(page, '今日复习')
  await expect(page.getByRole('heading', { name: '今日复习已完成' })).toBeVisible()
})

test('无收藏卡的旧小报也能在今日复习，离线答完并重载后不重排', async ({ page, context }) => {
  const issue = papers[0]
  const p = fresh()
  const k = issueKey(issue.day)
  const key = topicKey(articleTopic(issue.day, 0)!)
  for (const side of ['proof', 'news'] as const) {
    const at = now - (side === 'proof' ? 21 : 20) * day
    const move = (i: number, action: PrintAction) =>
      expect(editIssue(p, issue, readRecord(p, k), side, i, action, at)).toBe(true)
    for (let i = 0; i < 3; i++) {
      if (side === 'news' && i === 0) {
        move(i, { type: 'answer', value: 1 })
        move(i, { type: 'correct' })
      }
      move(i, { type: 'answer', value: 0 })
      move(i, { type: 'advance' })
    }
  }
  expect(p.knowledge).toBeUndefined()
  await start(page, p)
  await expect(page.locator('.today-list')).toContainText('复习一个知识点')
  await tap(page, '开始复习')
  await expect(page.locator('.knowledge-drill h2')).toHaveText(issue.notes[0].proof[0])
  await fit(page)
  await context.setOffline(true)
  try {
    await tap(page, issue.notes[0].proof[1])
    await expect(page.getByRole('heading', { name: '答对了' })).toBeVisible()
    await tap(page, '继续')
    await expect(page.getByRole('heading', { name: '今日复习已完成' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: '今日复习已完成' })).toBeVisible()
    const saved = await read(page)
    expect(saved.knowledge?.nodes[key]).toMatchObject({
      first: 'correct',
      last: 'correct',
      misses: 1,
      memory: { reps: 3 },
    })
    expect(saved.log).toEqual(p.log)
    expect(saved.cards).toEqual({})
    expect(currentXp(saved)).toBe(currentXp(p))
    await fit(page)
  } finally {
    await context.setOffline(false)
  }
})

test('两页同时交同一词的拼写和自评，锁内只接纳先送到的答案', async ({ page, context }) => {
  const p = fresh()
  const w = buildMailbags()[0].words.find((w) => /[\p{Script=Han}]/u.test(w.term))!
  const cue = wordCue(w, 1)
  enqueue(p, cue, now - day)
  const key = flashKey(p.cards[cue.id])!
  const before = structuredClone(p)
  reviewCard(p, cue.id, 1, 5, now - day)
  reconcileKnowledge(before, p, now - day)
  await start(page, p)
  await page.goto('/#review')
  await page.getByRole('button', { name: /开始复习/ }).tap()
  await tap(page, '显示答案')
  const other = await context.newPage()
  await other.goto('/#' + knowledgePath(key))
  await other.getByLabel('写下答案').fill(w.reading)

  // Queue both writes behind one test-controlled lock before either can
  // notify its neighbour. This exercises the stale-tab race deterministically.
  await page.evaluate(async () => {
    await new Promise<void>((held) => {
      void navigator.locks.request(
        'hiyori.v1',
        () =>
          new Promise<void>((release) => {
            Object.assign(window, { releaseReviewLock: release })
            held()
          }),
      )
    })
  })
  try {
    await tap(other, '核对答案')
    await expect(other.getByRole('button', { name: '核对答案' })).toBeDisabled()
    await page.locator('.rating button').nth(2).tap()
    await expect(page.locator('.rating')).toHaveAttribute('aria-busy', 'true')
  } finally {
    await page.evaluate(() =>
      (window as Window & typeof globalThis & { releaseReviewLock: () => void }).releaseReviewLock(),
    )
  }
  await expect(other.getByRole('heading', { name: '答对了' })).toBeVisible()
  await expect(page.locator('.review')).toContainText('本组已完成')
  const saved = await read(page)
  expect(saved.knowledge?.nodes[key]).toMatchObject({
    first: 'miss',
    last: 'correct',
    memory: { reps: 2 },
    correct: 1,
  })
  expect(saved.cards[cue.id].memory.reps).toBe(1)
  expect(saved.log).toEqual(p.log)
  expect(currentXp(saved)).toBe(currentXp(p))
  await other.close()
})

test('值班补测只走文字入口，刷新后保留看稿标记，不能把看稿答对算成独立听辨', async ({ page }) => {
  const q = JSON.parse(readFileSync('content/duty/hakata.json', 'utf8')) as Assignment
  const p = fresh()
  const k = dutyKey(q.id)
  const key = knowledgeKey('listening', 'duty:' + q.id)
  const act = (i: DutyIndex, ...actions: DutyAction[]) => {
    for (const action of actions)
      expect(changeDuty(p, q, i, readRecord(p, k), action, now - (i === 2 ? 20 : 21) * day)).toBe(true)
  }
  act(
    0,
    { kind: 'begin', seed: 91 },
    { kind: 'transcript' },
    { kind: 'choose', index: q.call.correct },
    { kind: 'submit' },
    { kind: 'close' },
  )
  act(
    1,
    ...q.desk.proof.map((index) => ({ kind: 'clip', index }) as const),
    { kind: 'choose', index: q.desk.correct },
    { kind: 'submit' },
    { kind: 'close' },
  )
  act(2, { kind: 'transcript' }, { kind: 'submit', text: q.later.accept[0] }, { kind: 'close' })
  await start(page, p)
  await tap(page, '开始复习')
  await expect(page.locator('.knowledge-drill')).toContainText(q.later.ask)
  await expect(page.getByLabel('写下答案')).toHaveCount(0)
  await expect(page.locator('.knowledge-transcript')).toHaveCount(0)
  await tap(page, '看原文')
  await expect(page.locator('.knowledge-transcript')).toContainText(q.later.script[0])
  await fit(page)
  await page.reload()
  await expect(page.locator('.knowledge-transcript')).toContainText(q.later.script[0])
  const during = await read(page)
  expect(during.knowledge?.nodes[key]?.hearing).toMatchObject({ shown: true, plays: 0, heard: false })
  await page.getByLabel('写下答案').fill(q.later.accept[0])
  await tap(page, '核对答案')
  await expect(page.locator('.knowledge-drill')).toContainText('本次用了提示')
  const saved = await read(page)
  expect(saved.knowledge?.nodes[key]).toMatchObject({
    last: 'assisted',
    weak: true,
    correct: 0,
    assisted: 3,
    memory: { reps: 3 },
  })
  expect(saved.knowledge?.nodes[key]?.hearing).toBeUndefined()
  expect(readRecord(saved, k)).toEqual(readRecord(p, k))
  expect(saved.log).toEqual(p.log)
  await tap(page, '继续')
  await expect(page.getByRole('heading', { name: '今日复习已完成' })).toBeVisible()
})
