import { readRecord } from '../../src/lib/domains'
import { listenForMP3 } from '../media'
import type { Page } from '@playwright/test'
import type { Profile } from '../../src/lib/profile'
import type { Office } from '../../src/postoffice/game'
import { expect, test } from '../observe'

test.use({ hasTouch: true, isMobile: true, screenshot: 'off' })

const profile = (page: Page): Promise<Profile> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!))
const office = async (page: Page, day = 1): Promise<Office> =>
  JSON.parse(readRecord(await profile(page), 'parcel:v1:' + day)!)
const round = async (page: Page) => (await office(page)).round!

async function listen(page: Page) {
  // Detached HTMLAudioElement: verify the real MP3 request and the end-of-playback gate.
  await listenForMP3(page, page.locator('.office-tools .btn'))
  await expect.poll(async () => (await round(page)).heard).toBe(true)
}

async function drop(page: Page, index: number) {
  // Hit the illustrated opening, not the word label beneath it.
  const slot = await page.locator('.office-rack img[src]').evaluate(async (image, i) => {
    await (image as HTMLImageElement).decode()
    image.scrollIntoView({ block: 'center', behavior: 'instant' })
    const rect = image.getBoundingClientRect()
    const x = rect.left + (rect.width * (i + 0.5)) / 3
    const y = rect.top + rect.height * 0.68
    const target = document.elementFromPoint(x, y)?.closest('button')
    return { x, y, matched: target === image.parentElement!.querySelectorAll('button')[i] }
  }, index)
  expect(slot.matched).toBe(true)
  await page.touchscreen.tap(slot.x, slot.y)
}

async function deliver(page: Page, id: string, mode: 'check slots' | 'silent' | 'audio') {
  const [term, kana] = id.split('・')
  const buttons = page.locator('.office-rack button')
  await expect(buttons).toHaveCount(3)
  await expect(page.locator('.office-rack button:enabled')).toHaveCount(0)
  if (mode === 'silent') {
    await page.locator('.office-tools .link').tap()
    await expect(page.locator('.office-clue')).toHaveText(kana)
    expect(await round(page)).toMatchObject({ heard: false, helped: true })
  } else {
    await listen(page)
    await expect(page.locator('.office-clue')).toHaveCount(0)
  }
  await expect(page.locator('.office-rack button:enabled')).toHaveCount(3)
  const terms = await buttons.allTextContents()
  const target = terms.indexOf(term)
  expect(target).toBeGreaterThanOrEqual(0)
  if (mode === 'check slots') {
    // The shuffle can place the right answer anywhere. Touch both decoys before the right slot.
    for (const i of [0, 1, 2].filter((i) => i !== target)) {
      await drop(page, i)
      await expect(buttons.nth(i)).toBeDisabled()
      await expect(page.locator('.office-paper .feedback.warn')).toContainText(terms[i])
      expect((await round(page)).last?.split('・')[0]).toBe(terms[i])
    }
  }
  await drop(page, target)
  await expect(page.locator('.office-success .office-word')).toBeVisible()
  expect(await round(page)).toMatchObject({ solved: true, last: id })
}

async function write(page: Page, id: string, correctMistake: boolean) {
  const [term, kana] = id.split('・')
  const input = page.locator('.parcel-form input')
  const check = page.locator('.parcel-form .btn')
  await expect(input).toHaveValue('')
  await expect(page.locator('.office-clue, .office-rack')).toHaveCount(0)
  if (/[一-龯々]/u.test(term)) {
    await expect(page.locator('.address-note strong')).toHaveText(term)
  } else {
    await expect(page.locator('.address-note')).toHaveCount(0)
    await listen(page)
  }
  if (correctMistake) {
    await page.locator('.pad-toggle button').first().tap()
    await page.locator('.pad-keys').getByRole('button', { name: 'あ', exact: true }).tap()
    await expect(input).toHaveValue('あ')
    await check.tap()
    await expect(page.locator('.office-paper .feedback.warn')).toContainText(kana)
    await page.reload()
    await expect(page.locator('.office-clue')).toHaveText(kana)
    expect(await round(page)).toMatchObject({ last: 'あ', misses: 1, solved: false })
  }
  await input.fill(kana)
  await check.tap()
  await expect(page.locator('.office-success .office-word')).toBeVisible()
  expect(await round(page)).toMatchObject({ last: kana, solved: true, misses: Number(correctMistake) })
}

async function finishRound(page: Page, mode: 'new' | 'return', retry?: string) {
  const state = await round(page)
  expect(state.mode).toBe(mode)
  expect(state.ids).toHaveLength(4)
  for (let step = 0; step < 8; step++) {
    const id = state.ids[step % 4]
    const listening = mode === 'new' ? step < 4 : step >= 4
    if (listening) {
      await deliver(page, id, step === 0 ? 'check slots' : step === 1 ? 'silent' : 'audio')
    } else await write(page, id, id === (retry ?? state.ids[0]))
    await page.locator('.office-success > .btn').tap()
    await expect.poll(async () => (await round(page)).results.length).toBe(step + 1)
  }
  await expect(page.locator('.post-list li')).toHaveCount(4)
  await expect(page.locator('.parcel-train img[src]')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  return state.ids
}

for (const [width, height] of [
  [320, 740],
  [390, 844],
]) {
  test(
    '小邮局 · ' + width + 'px 触屏离线投递、读音订正、隔日回投和复习去重',
    async ({ page, context }) => {
      test.setTimeout(90000)
      await page.setViewportSize({ width, height })
      const start = Date.parse('2027-01-12T10:00:00+08:00')
      const nextDay = start + 86400000
      await context.clock.setFixedTime(start)
      await page.goto('/#office/1')
      const picker = page.locator('.office-title select')
      const begin = page.locator('.office-paper').first().locator('button.btn.primary')
      const queue = page.locator('.office-paper > button.btn.secondary')
      const save = page.locator('.office-links .download-line button')
      await expect(page.locator('.status-dot.ready')).toBeVisible()
      await expect(page.locator('.delivery-preview > div')).toHaveCount(4)
      await save.tap()
      await expect(save).toBeDisabled({ timeout: 35000 })
      await begin.tap()
      await expect(page.locator('.office-rack button')).toHaveCount(3)
      const fresh = await round(page)
      await picker.selectOption('2')
      await expect(page).toHaveURL(/#office\/2$/)
      await begin.tap()
      await page.locator('.office-tools .link').tap()
      await expect(page.locator('.office-clue')).toBeVisible()
      const second = await office(page, 2)
      expect(second.round?.helped).toBe(true)
      await picker.selectOption('1')
      await expect(page).toHaveURL(/#office\/1$/)
      await expect(page.locator('.office-rack button')).toHaveCount(3)
      await context.setOffline(true)
      expect((await page.reload())?.fromServiceWorker()).toBe(true)
      await expect(picker).toHaveValue('1')
      await expect(picker.locator('option[value="3"]')).toBeDisabled()
      expect(await page.evaluate(() => navigator.onLine)).toBe(false)
      expect(await round(page)).toEqual(fresh)

      const ids = await finishRound(page, 'new')
      const first = await office(page)
      expect(first.sets).toBe(1)
      expect(first.ledger[ids[0]]).toMatchObject({ mistakes: 3, first: false, visits: 1 })
      expect(first.ledger[ids[1]].first).toBe(false)
      expect(first.ledger[ids[2]].first).toBe(true)
      expect((await profile(page)).cards).toEqual({})
      await queue.tap()
      // While the storage lock is pending the button is also temporarily disabled.
      await expect.poll(async () => Object.keys((await profile(page)).cards).length).toBe(2)
      await expect(queue).toBeDisabled()
      const cards = (await profile(page)).cards
      expect(Object.keys(cards).sort()).toEqual(
        ids
          .slice(0, 2)
          .map((id) => 'word:' + id)
          .sort(),
      )
      for (const card of Object.values(cards)) expect(card.memory.reps).toBe(0)
      await page.reload()
      await expect(queue).toBeDisabled()
      await page.locator('.office-paper > button.link').tap()
      await expect(page.locator('.delivery-preview')).toBeVisible()
      await context.clock.setFixedTime(nextDay - 1)
      await page.reload()
      await expect(page.locator('.delivery-preview')).toBeVisible()
      await expect(page.locator('.office-paper').first().locator('.btn.secondary')).toHaveCount(0)
      await context.clock.setFixedTime(nextDay)
      await page.reload()
      await expect(page.locator('.office-paper').first().locator('.btn.secondary')).toBeVisible()
      await begin.tap()
      await expect(page.locator('.parcel-form input')).toBeVisible()
      const returned = await finishRound(page, 'return', ids[0])
      expect(returned.toSorted()).toEqual(ids.toSorted())
      await expect(queue).toBeDisabled()
      const again = await office(page)
      expect(again.sets).toBe(2)
      for (const id of ids) {
        const missed = id === ids[0]
        expect(again.ledger[id]).toMatchObject({
          first: first.ledger[id].first,
          visits: 2,
          checkedAt: nextDay,
          lastHit: !missed,
          retained: missed ? 0 : 1,
        })
      }
      expect((await profile(page)).cards).toEqual(cards)
      expect(await office(page, 2)).toEqual(second)
    },
  )
}
