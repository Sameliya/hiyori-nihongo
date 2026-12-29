import { test, expect } from '../observe'
import { readSources } from '../../scripts/parse'
import { shuffle } from '../../src/lib/exam'
import { reviewSeed } from '../../src/lib/reviewOrder'
import { diagnostics, fresh, logEvent, mistake, type Profile } from '../../src/lib/profile'
import { questionError } from '../../src/lib/seats'

test.use({ isMobile: true, hasTouch: true, viewport: { width: 360, height: 780 } })

test('整卷同一时间进错题本，逐题打乱，重练后刷新仍保留新顺序', async ({ page }) => {
  const qs = readSources().papers.N1.slice(0, 25)
  const p = fresh()
  for (const q of qs) {
    const key = 'exam:N1:' + q.id
    mistake(p, questionError(q, -1, key, 100), Date.UTC(2026, 3, 5, 12))
  }
  await page.addInitScript((prior) => {
    if (!localStorage.getItem('hiyori.v1')) localStorage.setItem('hiyori.v1', JSON.stringify(prior))
  }, p)
  await page.goto('/#review')
  const open = () => page.getByRole('button', { name: /错题本/ }).tap()
  const dialog = page.getByRole('dialog')
  const answers = dialog.locator('button.answer')
  const positions = new Set<number>()
  await open()
  for (const [i, q] of qs.entries()) {
    await dialog.locator('.error-item').nth(i).tap()
    const order = shuffle(q.answers.length, reviewSeed(p.mistakes['exam:N1:' + q.id], p.drafts))
    await expect(answers).toHaveText(order.map((j, k) => String(k + 1) + q.answers[j]))
    positions.add(order.indexOf(0))
    await dialog.getByRole('button', { name: '‹ 全部错题' }).tap()
  }
  expect(positions.size).toBe(4)
  await dialog.locator('.error-item').first().tap()
  const before = await answers.allTextContents()
  await dialog.getByRole('button', { name: '查看上次作答与错因' }).tap()
  await expect(answers.first()).toBeDisabled()
  await dialog.getByRole('button', { name: '重新作答' }).tap()
  await expect(answers.first()).toBeEnabled()
  const after = await answers.allTextContents()
  expect(after).not.toEqual(before)
  await page.reload()
  await open()
  await dialog.locator('.error-item').first().tap()
  await expect(answers).toHaveText(after)
  await answers.filter({ hasText: qs[0].answers[0] }).tap()
  await expect(dialog).toContainText('已订正')
})

test('N1 即时应答错题重开后可离线听完整选项，订正不提高首答率', async ({ page, context }) => {
  const q = readSources().papers.N1.find((t) => t.type === '即时应答')!
  const key = 'exam:N1:' + q.id
  const p = fresh()
  const when = Date.now() - 10_000
  logEvent(p, key, q.bank, false, 2, 100, '考试', 5, when)
  mistake(p, questionError(q, 1, key, 100), when)
  const order = (profile: Profile) =>
    shuffle(q.answers.length, reviewSeed(profile.mistakes[key], profile.drafts))
  const saved = async () => page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!) as Profile)
  await page.addInitScript((prior) => {
    if (!localStorage.getItem('hiyori.v1')) localStorage.setItem('hiyori.v1', JSON.stringify(prior))
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.playbackRate = 4
      this.addEventListener(
        'playing',
        () => {
          if (this.currentSrc.startsWith('blob:')) {
            document.body.dataset.clips = String(1 + Number(document.body.dataset.clips ?? 0))
          }
        },
        { once: true },
      )
      return play.call(this)
    }
  }, p)
  await page.goto('/#review')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await page.getByRole('button', { name: /开始复习/ }).click()
  const front = page.locator('.review-card')
  await expect(front).not.toContainText(q.answers[0])
  await front.getByRole('button', { name: '重听整段' }).click()
  const clips = String(1 + q.answers.length)
  await expect(page.locator('body')).toHaveAttribute('data-clips', clips, { timeout: 12000 })
  await expect(front.getByRole('button', { name: '重听整段' })).toBeEnabled()
  await context.setOffline(true)
  try {
    await page.reload()
    await page.getByRole('button', { name: /错题本/ }).click()
    await page.locator('.error-item').filter({ hasText: q.id }).click()
    const dialog = page.getByRole('dialog')
    const answers = dialog.locator('button.answer')
    const play = dialog.getByRole('button', { name: '播放听力' })
    await expect(answers).toHaveCount(q.answers.length)
    await expect(answers.first()).toBeDisabled()
    await expect(dialog).not.toContainText(q.material)
    for (const option of q.answers) await expect(dialog).not.toContainText(option)
    await play.click()
    await expect(answers.first()).toBeEnabled({ timeout: 12000 })
    await expect(page.locator('body')).toHaveAttribute('data-clips', clips)
    await answers.nth(order(p).indexOf(1)).click()
    await expect(dialog).toContainText(q.material)
    await expect(dialog).toContainText(q.why)
    await expect(answers.locator('span')).toHaveText(order(p).map((i) => q.answers[i]))
    await dialog.getByRole('button', { name: '重新听答' }).click()
    await expect(dialog).not.toContainText(q.answers[0])
    await page.reload()
    await page.getByRole('button', { name: /错题本/ }).tap()
    await page.locator('.error-item').filter({ hasText: q.id }).tap()
    await expect(answers.first()).toBeDisabled()
    const second = order(await saved())
    expect(second).not.toEqual(order(p))
    await play.click()
    await expect(answers.first()).toBeEnabled({ timeout: 12000 })
    await answers.nth(second.indexOf(0)).click()
    await expect(dialog).toContainText('已订正')
    await expect(answers.locator('span')).toHaveText(second.map((i) => q.answers[i]))
    await expect.poll(async () => (await saved()).mistakes[key].solved).toBe(true)
    const after = await saved()
    const listening = diagnostics(after).find((d) => d.skill === '听力')!
    expect([listening.right, listening.total, listening.repeated]).toEqual([0, 1, 2])
    expect(after.cards['err:' + key].memory.reps).toBe(1)
    expect(after.log.filter((e) => e.kind === '温习')).toHaveLength(0)
  } finally {
    await context.setOffline(false)
  }
})
