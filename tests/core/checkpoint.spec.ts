import type { Page } from '@playwright/test'
import { test, expect } from '../observe'
import { planFor } from '../../content/station'
import { start } from '../../src/adventure/session'
import {
  checkpointStatus,
  changeCheckpoint,
  questionOrder,
  type CheckAction,
} from '../../src/checkpoint/engine'
import { interval } from '../../src/checkpoint/schema'
import { lessonTopic, topicKey } from '../../src/knowledge/schedule'
import { writeRecord } from '../../src/lib/domains'
import { fresh, type Profile } from '../../src/lib/profile'

test.use({
  viewport: { width: 320, height: 568 },
  isMobile: true,
  hasTouch: true,
  screenshot: 'off',
  reducedMotion: 'reduce',
})
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const press = (page: Page, name: string) => button(page, name).tap()
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') ?? '{}') as Profile)
const answer = (page: Page, name: string) =>
  page
    .locator('.cp-options button')
    .filter({ has: page.getByText(name.replace(' · ', '，'), { exact: true }) })
    .tap()
const width = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
}
const startAt = Date.UTC(2028, 1, 13, 4)
const key = topicKey(lessonTopic(1)!)
function fixture(stage: 'ready' | 'listening' | 'complete' = 'ready', day = 1) {
  const p = fresh()
  p.created = startAt - 200
  p.day = day
  p.onboarding = 'skipped'
  p.steps[day] = ['新知']
  const s = start(11)
  s.history = Array.from({ length: 4 }, (_, index) => ({
    ...s.current,
    solved: true,
    last: index === 1 ? (day === 2 ? '林' : '听林的留言') : '已交付',
  }))
  s.firstRun = s.history.slice()
  s.firstAt = startAt - 100
  writeRecord(p, 'adventure:v1:' + day, s)
  const plan = planFor(day)
  function act(a: CheckAction) {
    expect(changeCheckpoint(p, plan, p.checkpoints?.[day]?.revision ?? 0, a, startAt)).toBe(true)
  }
  if (stage !== 'ready') {
    for (const index of questionOrder(p.created, day, 1)) {
      if (index === 2) {
        if (stage === 'listening') break
        act({ type: 'show' })
      }
      act({ type: 'pick', index, value: plan.check[index].key })
      act({ type: 'next', index })
    }
  }
  return p
}
async function install(page: Page, p: Profile, path = '/#check/1') {
  await page.context().clock.install({ time: startAt })
  await page.context().clock.setFixedTime(startAt)
  await page.addInitScript((value) => {
    if (!localStorage.getItem('hiyori.v1')) localStorage.setItem('hiyori.v1', value)
  }, JSON.stringify(p))
  await page.goto(path)
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await expect(page.locator('.checkpoint')).toBeVisible()
  expect(await page.evaluate(() => Reflect.get(window, '__hiyoriTestMedia'))).toBe('simulated')
}

test('直接打开小测不会绕过学与练，未过关不可提前看迁移题', async ({ page }) => {
  const plan = planFor(1)
  await page.goto('/#check/1')
  await expect(page.locator('.checkpoint')).toContainText('先学本站词句，再完成委托。')
  await expect(page.locator('.cp-question')).toHaveCount(0)
  await expect(page.locator('.checkpoint')).not.toContainText(plan.check[0].ask)
  await page.goto('/#check/1/week')
  await expect(page.locator('.checkpoint')).not.toContainText(plan.week.ask)
  expect((await saved(page)).checkpoints).toBeUndefined()
})

test('三题首次提交才揭晓，刷新、离线订正与重新练习保留原始选择', async ({ page, context }) => {
  const p = fixture()
  const plan = planFor(1)
  await install(page, p)
  const sequence = questionOrder(p.created, 1, 1)
  for (const index of sequence.slice(0, 2)) {
    const item = plan.check[index]
    await expect(page.locator('.cp-prompt')).toHaveText(item.ask)
    await expect(page.locator('.cp-transcript,.cp-note,.cp-answers')).toHaveCount(0)
    await expect(page.locator('.checkpoint')).not.toContainText(item.why)
    await expect(page.getByRole('button', { name: '查词' })).toHaveCount(0)
    const selected = item.options[(item.key + Number(index === 1)) % 3].replace(' · ', '，')
    await answer(page, selected)
    await expect(page.locator('.cp-options [aria-pressed=true]')).toContainText(selected)
    const order = await page.locator('.cp-options button').allTextContents()
    await page.reload()
    await expect(page.locator('.cp-options button')).toHaveText(order)
    await expect(page.locator('.cp-options [aria-pressed=true]')).toContainText(selected)
    await width(page)
    await press(page, '下一题')
  }
  await expect(page.locator('.cp-listening')).toBeVisible()
  await expect(page.locator('.cp-options,.cp-transcript')).toHaveCount(0)
  expect((await saved(page)).knowledge).toBeUndefined()
  await context.setOffline(true)
  try {
    await press(page, '用文字作答')
    await expect(page.locator('.cp-transcript')).toBeVisible()
    const sound = plan.check[2]
    await answer(page, sound.options[sound.key])
    await expect(page.locator('.cp-submit')).toBeEnabled()
    await page.reload()
    await expect(page.locator('.cp-transcript')).toBeVisible()
    await expect(page.locator('.checkpoint')).not.toContainText(sound.why)
    await press(page, '交卷')
    await expect(page.locator('.cp-review')).toContainText(plan.check[1].why)
    await expect(page.locator('.cp-finish')).toHaveCount(0)
    const original = await saved(page)
    expect(original.checkpoints![1].first?.hits).toEqual([true, false, true])
    expect(original.knowledge!.nodes[key]).toMatchObject({
      first: 'miss',
      weak: true,
      memory: { reps: 1 },
    })
    expect(original.checkpoints![1].passedAt).toBeUndefined()
    await answer(page, plan.check[1].options[plan.check[1].key])
    await expect(page.locator('.cp-submit')).toBeEnabled()
    await page.reload()
    await press(page, '确认订正')
    await expect(page.locator('.cp-finish')).toContainText('首次答对 2/3 题')
    await expect(page.locator('.cp-finish')).toContainText('不计独立听辨')
    await expect(page.locator('.cp-finish')).toContainText('隔日测')
    await expect(page.locator('.station-next button.journal-onward')).toBeVisible()
    await width(page)
    await press(page, '重新练习')
    await expect(page.locator('.cp-options [aria-pressed=true]')).toHaveCount(0)
    await press(page, '结束重练')
    await expect(page.locator('.cp-finish')).toBeVisible()
    await page.reload()
    await expect(page.locator('.cp-finish')).toBeVisible()
    const restored = await saved(page)
    expect(restored.checkpoints![1].first).toEqual(original.checkpoints![1].first)
    expect(restored.checkpoints![1].repaired).toEqual([1])
    expect(restored.knowledge).toEqual(original.knowledge)
    expect(restored.scores).toEqual([])
    expect(restored.log.some((e) => e.skill === '听力')).toBe(false)
  } finally {
    await context.setOffline(false)
  }
})

test('旧回调、停播与静音模拟都不给首听分，完整事件结束才出现选项', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await install(page, fixture('listening'))
  // Never allow the test to call play() unless the inert adapter is installed.
  expect(await page.evaluate(() => Reflect.get(window, '__hiyoriTestMedia'))).toBe('simulated')
  const play = page.locator('.cp-listening .sound')
  await expect(play).toHaveText('听对话')
  await play.tap()
  await expect.poll(async () => (await saved(page)).checkpoints?.[1].active?.plays).toBe(1)
  await expect(play).toContainText('停止')
  await play.tap()
  await expect(page.locator('.cp-options')).toHaveCount(0)
  await page.reload()
  await expect(play).toHaveText('再听一遍')
  await play.tap()
  await expect(page.locator('.cp-options button')).toHaveCount(3, { timeout: 18000 })
  await expect(page.locator('.cp-transcript')).toHaveCount(0)
  const item = planFor(1).check[2]
  await answer(page, item.options[item.key])
  await press(page, '交卷')
  await expect(page.locator('.cp-finish')).toContainText('重听完成')
  const p = await saved(page)
  expect(p.checkpoints?.[1].first).toMatchObject({
    plays: 2,
    script: false,
    heard: true,
    verified: false,
  })
  expect(checkpointStatus(p, 1).independent).toBe(false)
  expect(p.log.some((s) => s.skill === '听力')).toBe(false)
})

test('不泄露隔日答案，七日题可以隔天重答，重开和双页连交只记同一轮', async ({ page, context }) => {
  const plan = planFor(1)
  const setTime = async (n: number, phase: 'tomorrow' | 'week') => {
    await context.clock.setFixedTime(startAt + n)
    // Going to the very same hash causes WebKit to start a second document
    // navigation. Reload the active page once, after any change of section.
    const target = '#check/1/' + phase
    if (new URL(page.url()).hash !== target) {
      await page.goto('/' + target)
      await expect(page.locator('.cp-top')).toContainText(phase === 'week' ? '七日测' : '隔日测')
    }
    await page.reload()
    await expect(page.locator('.cp-top')).toContainText(phase === 'week' ? '七日测' : '隔日测')
  }
  await install(page, fixture('complete'), '/#check/1/week')
  await expect(page.locator('.checkpoint')).not.toContainText(plan.week.ask)
  await expect(page.locator('.cp-options')).toHaveCount(0)
  await setTime(interval - 1, 'tomorrow')
  await expect(page.locator('.checkpoint')).not.toContainText(plan.tomorrow.ask)
  await setTime(interval, 'tomorrow')
  const other = await context.newPage()
  try {
    await other.goto('/#check/1/tomorrow')
    await expect(other.locator('.cp-question')).toBeVisible()
    await answer(page, plan.tomorrow.options[plan.tomorrow.key])
    await expect(other.locator('.cp-submit')).toBeEnabled()
    await page.reload()
    await expect(page.locator('.cp-submit')).toBeEnabled()
    // Hold the origin lock so that both taps actually precede either write.
    await page.evaluate(
      () =>
        new Promise<void>((held) => {
          void navigator.locks.request(
            'hiyori.v1',
            () =>
              new Promise<void>((release) => {
                Object.assign(window, { releaseCheck: release })
                held()
              }),
          )
        }),
    )
    try {
      await press(page, '提交答案')
      await press(other, '提交答案')
      await expect(page.locator('.cp-submit')).toBeDisabled()
      await expect(other.locator('.cp-submit')).toBeDisabled()
    } finally {
      await page.evaluate(() =>
        (window as Window & typeof globalThis & { releaseCheck: () => void }).releaseCheck(),
      )
    }
    await expect(page.locator('.cp-review')).toContainText(plan.tomorrow.why)
    await expect(other.locator('.cp-review')).toContainText(plan.tomorrow.why)
    expect((await saved(page)).checkpoints?.[1].tomorrow?.attempts).toBe(1)
  } finally {
    await other.close()
  }
  await setTime(7 * interval - 1, 'week')
  await expect(page.locator('.checkpoint')).not.toContainText(plan.week.ask)
  await setTime(7 * interval, 'week')
  const wrong = (plan.week.key + 1) % 3
  await answer(page, plan.week.options[wrong])
  await press(page, '提交答案')
  await expect(page.locator('.cp-review')).toContainText('这次没答对')
  await expect(page.locator('.cp-options,.cp-mastery')).toHaveCount(0)
  await setTime(8 * interval, 'week')
  await expect(page.locator('.cp-question')).not.toContainText(plan.week.why)
  await answer(page, plan.week.options[plan.week.key])
  await press(page, '提交答案')
  await expect(page.locator('.cp-mastery')).toContainText('已掌握')
  await width(page)
  await page.reload()
  await expect(page.locator('.cp-mastery')).toBeVisible()
  const p = await saved(page)
  expect(p.checkpoints?.[1].week).toMatchObject({
    attempts: 2,
    first: { choice: wrong, hit: false },
    latest: { hit: true },
  })
  expect(p.knowledge!.nodes[key].memory.reps).toBe(4)
  expect(p.scores).toEqual([])
  await press(page, '回到今日复习')
  await expect(page).toHaveURL(/#today$/)
})
