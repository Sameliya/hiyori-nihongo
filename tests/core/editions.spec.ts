import { quietMedia } from '../../scripts/quiet-media.mjs'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { test, expect } from '../observe'
import { reservePaper } from '../../scripts/reserve'
import { takeKey } from '../../src/lib/speechKeys'
import { shuffle } from '../../src/lib/exam'
import { reviewSeed } from '../../src/lib/reviewOrder'
import type { Question } from '../../src/lib/course'
import type { Profile } from '../../src/lib/profile'
import type { Reserve } from '../../src/lib/editions'

const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
test.use(phone)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tap = (page: Page, name: string) => button(page, name).tap()
const read = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}'))
const nameFor = (id: Reserve) => 'N1 ' + id.slice(-1) + ' 卷'
const paperTitle = (id: Reserve) => 'N1 模拟考（' + id.slice(-1) + ' 卷）'
const spoken = (q: Question) => ['概要理解', '即时应答'].includes(q.type)
async function openPaper(page: Page, id: Reserve) {
  await page.goto('/#exam')
  const row = page.locator('.exam-row').filter({ hasText: paperTitle(id) })
  await expect(row).toContainText('101 题')
  await row.tap()
  await expect(page).toHaveURL(new RegExp('#exam/' + id + '$'))
  await expect(page.locator('.main-wrap h1')).toContainText(paperTitle(id))
}
async function checkOptions(page: Page, q: Question, order: number[]) {
  const card = page.locator('.question-card')
  await expect(card.locator('.badge')).toHaveText(q.type)
  await expect(card.locator('h3')).toHaveText(spoken(q) ? '听完题目和选项，按播放顺序选编号' : q.prompt)
  const choices = card.locator('button.answer')
  await expect(choices.locator('span')).toHaveText(
    order.map((i, k) => (spoken(q) ? '第 ' + (k + 1) + ' 个回答' : q.answers[i])),
  )
  await expect(choices.locator('b')).toHaveText(order.map((_, i) => String(i + 1)))
  if (q.bank === '听力') await expect(card.locator('.passage')).toHaveCount(0)
  else if (q.material) await expect(card.locator('.passage')).toHaveText(q.material)
  return choices
}

// Compare the exported JSON after importing it through the product's own UI
// in an empty, isolated mobile profile.
async function backup(page: Page, id: Reserve, snapshot: Profile) {
  await tap(page, '备份与恢复')
  const pending = page.waitForEvent('download')
  await tap(page, '导出完整 JSON')
  const file = await (await pending).path()
  await tap(page, '关闭')
  const restored = await page.context().browser()!.newPage(phone)
  await quietMedia(restored)
  try {
    await restored.goto(new URL('/#exam', page.url()).href)
    await tap(restored, '备份与恢复')
    await restored.locator('input[type=file]').setInputFiles(file)
    await tap(restored, '确认恢复')
    await expect(restored.getByText('已恢复进度与设置')).toBeVisible()
    await restored.reload()
    await expect(restored.locator('.site-header')).toBeVisible()
    const copy = await read(restored)
    expect(copy.scores).toEqual(snapshot.scores)
    expect(copy.mistakes).toEqual(snapshot.mistakes)
    expect(copy.scores[0].id).toBe(id)
  } finally {
    await restored.close()
  }
}

for (const id of ['N1B', 'N1C'] as const) {
  test(nameFor(id) + ' · 手机逐题完成 101 题，打乱选项、分项成绩、解析及跨设备恢复', async ({ page }) => {
    test.setTimeout(125000)
    const questions = reservePaper(id)
    expect(questions).toHaveLength(101)
    await openPaper(page, id)
    await tap(page, '自由练习')
    await expect(page.locator('.exam-sheet .numbers button')).toHaveCount(101)
    await expect.poll(async () => Boolean((await read(page)).attempts?.[id])).toBe(true)
    const { seed, timed } = (await read(page)).attempts[id]
    expect(timed).toBe(false)
    // Miss different numbers of questions in each scoring section.
    const wrong = [1, 26, 46, 60, 71, 77, 86, 93, 100]
    const answers: number[] = []
    const positions = new Set<number>()
    let shuffled = 0
    for (const [i, q] of questions.entries()) {
      const number = i + 1
      const order = shuffle(q.answers.length, seed + i)
      const choices = await checkOptions(page, q, order)
      const raw = wrong.includes(number) ? 1 : 0
      const answer = choices.nth(order.indexOf(raw))
      await answer.tap()
      await expect(answer).toHaveAttribute('aria-pressed', 'true')
      answers.push(raw)
      if (!spoken(q)) {
        positions.add(order.indexOf(0))
        if (order.some((n, j) => n !== j)) shuffled++
      }
      if (number === 46 || number === 93) {
        await tap(page, '标记')
        await page.reload()
        await checkOptions(page, q, order)
        await expect(answer).toHaveAttribute('aria-pressed', 'true')
        await expect(page.locator('.exam-sheet .numbers .flagged')).toHaveCount(number === 46 ? 1 : 2)
      }
      if (number < 101) await tap(page, '下一题')
    }
    expect(positions.size).toBe(4)
    expect(shuffled).toBeGreaterThan(55)
    await expect(page.locator('.exam-sheet .numbers .filled')).toHaveCount(101)
    await tap(page, '检查并提交')
    await expect(page.getByRole('dialog')).toContainText('已答 101 题，0 题未答，已标记 2 题')
    await tap(page, '确认交卷')
    // 43/45 × 60, 23/26 × 60 and 26/30 × 60, rounded per section.
    await expect(page.getByTestId('score')).toHaveText('162/180')
    await expect(page.getByText('答对 92/101 题', { exact: false })).toBeVisible()
    const parts = page.locator('.exam-block')
    await expect(parts.locator('b')).toHaveText(['语言知识', '读解', '听解'])
    await expect(parts.locator('span')).toHaveText([57, 53, 52].map((n) => n + '/60 分（最低 19 分）'))
    const result = await read(page)
    expect(result.scores).toHaveLength(1)
    expect(result.scores[0]).toMatchObject({
      id,
      right: 92,
      score: 162,
      sitting: { id, seed, timed: false, answers, flagged: [45, 92] },
    })
    expect(result.attempts[id]).toBeUndefined()
    expect(Object.keys(result.mistakes).sort()).toEqual(
      wrong.map((n) => 'exam:' + id + ':' + id + '-' + n).sort(),
    )
    await page.reload()
    await expect(page.getByTestId('score')).toHaveText('162/180')
    await expect(page.locator('.numbers button')).toHaveCount(101)
    await expect(page.locator('.numbers button.missed')).toHaveText(wrong.map(String))
    await page.getByLabel('解析筛选').selectOption('错题')
    await expect(page.locator('.numbers button')).toHaveText(wrong.map(String))
    for (const n of wrong) {
      await page
        .locator('.numbers')
        .getByRole('button', { name: String(n), exact: true })
        .tap()
      const q = questions[n - 1]
      await expect(page.locator('.question-card .feedback')).toContainText(q.why)
      await expect(page.locator('.answer.correct span')).toHaveText(q.answers[0])
      await expect(page.locator('.answer.incorrect span')).toHaveText(q.answers[1])
    }
    await tap(page, '查看历次成绩')
    const history = page.locator('button.exam-block')
    await expect(history).toHaveCount(1)
    await expect(history).toContainText('162/180')
    await history.tap()
    await expect(page.getByTestId('score')).toHaveText('162/180')
    await tap(page, '返回试卷列表')
    await expect(page.locator('.exam-row').filter({ hasText: paperTitle(id) })).toContainText(
      '最近 162 分',
    )
    await expect(
      page
        .locator('.exam-row')
        .filter({ hasText: paperTitle(id === 'N1B' ? 'N1C' : 'N1B') })
        .locator('.exam-status'),
    ).toHaveText('查看试卷')
    await backup(page, id, result)
  })
}

// Follow the blobs passed to the native audio player. Fingerprint the exact
// bytes before revocation, but only count playback after a real ended event.
async function monitor(page: Page) {
  await page.addInitScript(() => {
    const clips: string[] = []
    Object.assign(window, { heardClips: clips })
    const blobs = new Map<string, Blob>()
    const create = URL.createObjectURL.bind(URL)
    const revoke = URL.revokeObjectURL.bind(URL)
    URL.createObjectURL = (obj) => {
      const url = create(obj)
      if (obj instanceof Blob && obj.type === 'audio/mpeg') blobs.set(url, obj)
      return url
    }
    URL.revokeObjectURL = (url) => {
      blobs.delete(url)
      revoke(url)
    }
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      const blob = blobs.get(this.src)
      if (blob) {
        const hash = blob.arrayBuffer().then((data) => crypto.subtle.digest('SHA-256', data))
        this.playbackRate = 4
        this.addEventListener(
          'ended',
          async () => {
            clips.push(
              Array.from(new Uint8Array(await hash), (n) => n.toString(16).padStart(2, '0')).join(''),
            )
          },
          { once: true },
        )
      }
      return play.call(this)
    }
  })
}

function expectedClips() {
  const dir = 'public/aivis-voice/exam/'
  const bytes = readFileSync(dir + 'data.pack')
  const index: Record<string, [number, number]> = JSON.parse(readFileSync(dir + 'index.json', 'utf8'))
  return (q: Question, order: number[]) => {
    const keys = q.material.split('\n').map((_, i) => q.id + ':line:' + i)
    if (q.type !== '即时应答') keys.push(q.id + ':prompt')
    if (spoken(q)) keys.push(...order.map((n) => q.id + ':choice:' + n))
    return keys.map((key) => {
      const [at, size] = index[key]
      return createHash('sha256')
        .update(bytes.subarray(at, at + size))
        .digest('hex')
    })
  }
}

async function hear(page: Page, expected: string[]) {
  const heard = () => page.evaluate(() => (window as unknown as { heardClips: string[] }).heardClips)
  const before = (await heard()).length
  await tap(page, '播放听力')
  await expect.poll(async () => (await heard()).length, { timeout: 45000 }).toBe(before + expected.length)
  expect((await heard()).slice(before)).toEqual(expected)
  await expect(button(page, '播放听力')).toBeEnabled()
}

test('N1 B 卷 · 断网重开，按本卷原声核对题干、问题、选项顺序和错题重听', async ({ page, context }) => {
  test.setTimeout(155000)
  const questions = reservePaper('N1B')
  const clips = expectedClips()
  await monitor(page)
  await openPaper(page, 'N1B')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await tap(page, '下载 N1 模拟考（B 卷）')
  await expect(button(page, 'N1 模拟考（B 卷）已存好')).toBeDisabled({ timeout: 30000 })
  await context.setOffline(true)
  try {
    await page.reload()
    await expect(button(page, 'N1 模拟考（B 卷）已存好')).toBeDisabled()
    await tap(page, '自由练习')
    await expect(page.locator('.exam-sheet .numbers button')).toHaveCount(101)
    await expect.poll(async () => Boolean((await read(page)).attempts?.N1B)).toBe(true)
    const { seed } = (await read(page)).attempts.N1B
    // Ordinary comprehension has printed options. Overview and rapid reply
    // have spoken options. Only the latter omits the separate prompt clip.
    for (const n of [77, 86, 93]) {
      const q = questions[n - 1]
      await tap(page, '跳至第 ' + n + ' 题')
      const order = shuffle(q.answers.length, seed + n - 1)
      const buttons = await checkOptions(page, q, order)
      await hear(page, clips(q, order))
      const selection = buttons.nth(order.indexOf(1))
      await selection.tap()
      await expect(selection).toHaveAttribute('aria-pressed', 'true')
    }
    await tap(page, '交卷')
    await expect(page.getByRole('dialog')).toContainText('98 题未答')
    await tap(page, '确认交卷')
    await expect(page.getByTestId('score')).toHaveText('0/180')
    const submitted = await read(page)
    expect(submitted.scores[0].sitting.played).toEqual([76, 85, 92])
    await tap(page, '去复习')
    await page.getByRole('button', { name: /错题本/ }).tap()
    const dialog = page.getByRole('dialog')
    for (const n of [93, 77]) {
      const q = questions[n - 1]
      const mistake = submitted.mistakes['exam:N1B:' + q.id]
      expect(mistake).toMatchObject({
        material: q.material,
        given: q.answers[1],
        answer: q.answers[0],
        audio: q.id + ':line:0',
      })
      await dialog.getByLabel('筛选错题').fill(q.id)
      await dialog.locator('.error-item').filter({ hasText: q.id }).tap()
      const order = shuffle(q.answers.length, reviewSeed(mistake, submitted.drafts))
      const buttons = await checkOptions(page, q, order)
      await expect(buttons.first()).toBeDisabled()
      await hear(page, clips(q, order))
      await expect(buttons.first()).toBeEnabled()
      await buttons.nth(order.indexOf(0)).tap()
      await expect(dialog).toContainText('已订正')
      await expect(dialog.locator('.passage')).toHaveText(q.material)
      await expect(buttons.locator('span')).toHaveText(order.map((i) => q.answers[i]))
      await tap(page, '‹ 全部错题')
    }
    expect((await read(page)).scores).toEqual(submitted.scores)
  } finally {
    await context.setOffline(false)
  }
})

for (const [level, n, answerVoice] of [
  ['N5', 67, 'mao'],
  ['N4', 82, 'kohaku'],
] as const) {
  test(level + ' 第 ' + n + ' 题借用课内原句时，应答者和随机选项顺序保持一致', async ({ page }) => {
    test.setTimeout(60000)
    const q: Question = JSON.parse(readFileSync('public/library.json', 'utf8')).papers[level][n - 1]
    const readMeta = (v: string) =>
      JSON.parse(readFileSync('public/aivis-voice/' + v + '/manifest.json', 'utf8')).clips
    const roles = { ...readMeta('course1'), ...readMeta('course2'), ...readMeta('levels') }
    await monitor(page)
    await page.goto('/#exam/' + level)
    await tap(page, '自由练习')
    await expect.poll(async () => Boolean((await read(page)).attempts?.[level])).toBe(true)
    const { seed } = (await read(page)).attempts[level]
    await tap(page, '跳至第 ' + n + ' 题')
    const order = shuffle(q.answers.length, seed + n - 1)
    const answers = order.map((i) => {
      const raw = q.answers[i]
      const row = roles[takeKey(raw, 1, answerVoice)] ?? roles[raw]
      expect(row.parts[0].voice).toBe(answerVoice)
      return row.sha256
    })
    expect(roles[q.material].parts[0].voice).not.toBe(answerVoice)
    await checkOptions(page, q, order)
    await hear(page, [roles[q.material].sha256, ...answers])
  })
}
