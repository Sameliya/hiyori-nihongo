import type { Page } from '@playwright/test'
import { test, expect } from '../observe'
import { task, tickets, label } from '../../src/starter/itinerary'
import type { Profile } from '../../src/lib/profile'

test.use({
  viewport: { width: 320, height: 568 },
  isMobile: true,
  hasTouch: true,
  reducedMotion: 'reduce',
  screenshot: 'off',
})

const profile = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}') as Profile)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const pick = (page: Page, glyph: string) =>
  page.locator('.starter-picks').getByRole('button', { name: glyph, exact: true })
const fits = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  const controls = page.locator('.starter-ticket button:visible')
  const narrow = await controls.evaluateAll(
    (elements) =>
      elements.filter(
        (e) => e.getBoundingClientRect().width < 43 || e.getBoundingClientRect().height < 43,
      ).length,
  )
  expect(narrow).toBe(0)
}

test('第 0 站 · 前两行各五字，遮住读音后断网重开。拼好两张名牌和两句回应，才出发', async ({
  page,
  context,
}) => {
  test.setTimeout(65000)
  const media: string[] = []
  page.on('request', (req) => {
    if (new URL(req.url()).pathname.includes('/voice/')) media.push('voice')
  })
  await page.goto('/#starter/0')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await expect(page.locator('.starter-ticket .eyebrow')).toHaveText('五十音入门')
  await expect(page.locator('.starter-ticket h1')).toHaveText('あ 行元音')
  await expect(page.locator('.starter-intro')).toHaveText('点假名看口型，点喇叭听发音。')
  await expect(page.locator('.starter-study b')).toHaveText(['あ', 'い', 'う', 'え', 'お'])
  await expect(page.locator('.starter-ticket')).not.toContainText('219')
  await page.locator('.starter-study button').nth(1).tap()
  await expect(page.locator('.starter-tip strong')).toHaveText('い')
  let missed = ''
  for (const [i, t] of tickets[0].entries()) {
    await expect(page.locator('.starter-study b')).toHaveText(t.glyphs)
    await fits(page)
    await button(page, t.kind === 'read' ? '遮住读音，认一认' : '拼一拼').tap()
    await expect(page.locator('.starter-picks')).toBeVisible()
    await expect(page.locator('.starter-study')).toHaveCount(0)
    const step = (await profile(page)).starter![0]
    const { answers, choices } = task(0, i, step.seed)
    expect(step.completed).toHaveLength(i)
    await fits(page)
    for (const [j, glyph] of answers.entries()) {
      if (t.kind === 'read')
        await expect(page.locator('.starter-target > strong')).toHaveText(label(glyph))
      else
        await expect(page.locator('.starter-name >span[aria-current=step] small')).toHaveText(
          label(glyph),
        )
      if ((i === 0 && j === 0) || (i === 3 && j === 1)) {
        if (!i) {
          missed = glyph
          await pick(
            page,
            choices.find((c) => c !== glyph)!,
          ).tap()
          await expect(page.locator('.starter-note')).toHaveAttribute('data-missed', 'true')
        }
        await context.setOffline(true)
        try {
          await page.reload()
          await expect(page.locator('.starter-picks')).toBeVisible()
          if (!i) await expect(page.locator('.starter-note')).toHaveAttribute('data-missed', 'true')
          else await expect(page.locator('.starter-name strong').first()).toHaveText('た')
          expect((await profile(page)).starter?.[0].turn?.at).toBe(j)
          await fits(page)
        } finally {
          await context.setOffline(false)
        }
      }
      await pick(page, glyph).tap()
    }
  }
  await expect(page.locator('.starter-stubs span')).toHaveText(['リン', 'たなか', 'はい', 'です'])
  await expect(page.locator('.starter-end')).toContainText('独立认出 9 个')
  const p = await profile(page)
  expect(p.onboarding).toBe('zero')
  expect(p.kanaLog[missed]).toBeUndefined()
  expect(Object.keys(p.kanaLog)).toHaveLength(9)
  expect(p.steps).toEqual({})
  expect(p.scores).toEqual([])
  expect(p.starter?.[0].completed).toHaveLength(6)
  expect(media).toHaveLength(0)
  await page.reload()
  await button(page, '去第 01 站').tap()
  await expect(page).toHaveURL(/#lesson\/1\/0$/)
  await expect(page.locator('.lesson')).toBeVisible()
})

test('选学假名 · 每次只看一组，特殊音用文字区分，允许回到手帐或直接看全表', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#starter/7')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await expect(page.locator('.starter-study b')).toHaveText(['っ', 'ッ', 'ー', 'ゔ', 'ヴ'])
  await button(page, '遮住读音，认一认').tap()
  await expect(page.locator('.starter-picks')).toBeVisible()
  const { answers } = task(7, 0, (await profile(page)).starter![7].seed)
  for (const g of answers) {
    await expect(page.locator('.starter-target > strong')).toHaveText(label(g))
    await pick(page, g).tap()
  }
  await expect(page.locator('.starter-study b')).toHaveText(['きゃ', 'きゅ', 'きょ'])
  await fits(page)
  await button(page, '回到第 07 站').tap()
  await expect(page).toHaveURL(/#journal\/7$/)
  await page.goto('/#starter/7')
  await expect(page.locator('.starter-study b')).toHaveText(['きゃ', 'きゅ', 'きょ'])
  await button(page, '五十音全表').tap()
  await expect(page).toHaveURL(/#kana$/)
  await expect(page.locator('.kana-work')).toBeVisible()
})

test('同一道认读在两个标签页交出不同答案，写锁释放后只保留第一份', async ({ page, context }) => {
  await page.goto('/#starter/0')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await button(page, '遮住读音，认一认').tap()
  await expect(page.locator('.starter-picks')).toBeVisible()
  const { answers, choices } = task(0, 0, (await profile(page)).starter![0].seed)
  const other = await context.newPage()
  try {
    await other.goto('/#starter/0')
    await expect(other.locator('.starter-picks')).toBeVisible()
    for (const tab of [page, other]) {
      await expect(tab.locator('.starter-target > strong')).toHaveText(label(answers[0]))
      await expect(pick(tab, answers[0])).toBeEnabled()
    }
    const queued = () =>
      page.evaluate(async () => {
        const { pending = [] } = await navigator.locks.query()
        return pending.filter((lock) => lock.name === 'hiyori.v1').length
      })
    await page.evaluate(
      () =>
        new Promise<void>((held) => {
          void navigator.locks.request(
            'hiyori.v1',
            () =>
              new Promise<void>((release) => {
                Object.assign(window, { releaseStarter: release })
                held()
              }),
          )
        }),
    )
    try {
      // A completed touch need not have dispatched its click in WebKit yet.
      // Verify the order of the two pending writes before releasing either.
      await pick(page, answers[0]).tap()
      await expect.poll(queued).toBe(1)
      const wrong = choices.find((c) => c !== answers[0])!
      await pick(other, wrong).tap()
      await expect.poll(queued).toBe(2)
      await expect(pick(page, answers[0])).toBeDisabled()
      await expect(pick(other, wrong)).toBeDisabled()
    } finally {
      await page.evaluate(() =>
        (window as Window & typeof globalThis & { releaseStarter: () => void }).releaseStarter(),
      )
    }
    for (const tab of [page, other]) {
      await expect(tab.locator('.starter-target > strong')).toHaveText(label(answers[1]))
      const saved = await profile(tab)
      expect(saved.starter?.[0].rev).toEqual(2)
      expect(saved.log).toHaveLength(1)
      expect(saved.kanaLog[answers[0]]).toEqual(['认读'])
      expect(saved.mistakes).toEqual({})
    }
  } finally {
    await other.close()
  }
})

// Simulate the delay between receiving the next Web Lock and seeing a
// different renderer's localStorage write. Both tabs still use the real
// browser lock, save handler, revision checks and scoring path.
type HeldStorage = Window & {
  lag: { reads: number; writes: number; release: () => void }
}
async function delayIncomingSave(tab: Page) {
  await tab.evaluate(() => {
    const key = 'hiyori.v1'
    const previous = localStorage.getItem(key)
    const { getItem, setItem } = Storage.prototype
    let submitted = false
    document.querySelector('.starter-picks')!.addEventListener(
      'click',
      () => {
        submitted = true
      },
      { once: true, capture: true },
    )
    const lag = {
      reads: 0,
      writes: 0,
      release() {
        Storage.prototype.getItem = getItem
        Storage.prototype.setItem = setItem
        window.dispatchEvent(
          new StorageEvent('storage', {
            key,
            oldValue: previous,
            newValue: localStorage.getItem(key),
            storageArea: localStorage,
          }),
        )
      },
    }
    Storage.prototype.getItem = function (name) {
      if (this !== localStorage || name !== key) return getItem.call(this, name)
      if (submitted) lag.reads++
      return previous
    }
    Storage.prototype.setItem = function (name, value) {
      if (this === localStorage && name === key) lag.writes++
      setItem.call(this, name, value)
    }
    Object.assign(window, { lag })
  })
}

for (const timeout of [false, true]) {
  test(
    '第二页暂时看不到第一份答案，' + (timeout ? '超时保留首答' : '看到新版后放弃旧题'),
    async ({ page, context }) => {
      await page.goto('/#starter/0')
      await expect(page.locator('.status-dot.ready')).toBeVisible()
      await page.locator('.starter-ticket .btn.primary').tap()
      await expect(page.locator('.starter-picks')).toBeVisible()
      const { answers, choices } = task(0, 0, (await profile(page)).starter![0].seed)
      const other = await context.newPage()
      try {
        await other.goto('/#starter/0')
        await expect(other.locator('.starter-target > strong')).toHaveText(label(answers[0]))
        await delayIncomingSave(other)
        await pick(page, answers[0]).tap()
        await expect(page.locator('.starter-target > strong')).toHaveText(label(answers[1]))
        const accepted = await profile(page)
        expect(accepted.starter![0].rev).toBe(2)
        await pick(
          other,
          choices.find((c) => c !== answers[0])!,
        ).tap()
        await expect
          .poll(() => other.evaluate(() => (window as unknown as HeldStorage).lag.reads))
          .toBeGreaterThan(0)
        if (timeout)
          await expect(other.locator('.starter-ticket .warning')).toHaveText('保存失败，请重试。')
        expect(await other.evaluate(() => (window as unknown as HeldStorage).lag.writes)).toBe(0)
        await other.evaluate(() => (window as unknown as HeldStorage).lag.release())
        await expect(other.locator('.starter-target > strong')).toHaveText(label(answers[1]))
        await expect(pick(other, answers[1])).toBeEnabled()
        if (!timeout)
          await expect(other.locator('.starter-ticket .warning')).toHaveText(
            '另一页已更新进度，请从当前题目继续。',
          )
        for (const tab of [page, other]) {
          const saved = await profile(tab)
          expect(saved.starter).toEqual(accepted.starter)
          expect(saved.kanaLog[answers[0]]).toEqual(['认读'])
          expect(saved.log).toEqual(accepted.log)
          expect(saved.mistakes).toEqual({})
        }
      } finally {
        await other.close()
      }
    },
  )
}

test('同步数据库被禁用时，五十音仍可保存和重开', async ({ page }) => {
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (name, version) {
      if (name === 'hiyori-write-fence') throw new DOMException('Test: blocked', 'SecurityError')
      return open.call(this, name, version)
    }
  })
  await page.goto('/#starter/0')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await button(page, '遮住读音，认一认').tap()
  await expect(page.locator('.starter-picks')).toBeVisible()
  const { answers } = task(0, 0, (await profile(page)).starter![0].seed)
  await pick(page, answers[0]).tap()
  await expect(page.locator('.starter-target > strong')).toHaveText(label(answers[1]))
  await page.reload()
  await expect(page.locator('.starter-target > strong')).toHaveText(label(answers[1]))
  const saved = await profile(page)
  expect(saved.starter?.[0].rev).toBe(2)
  expect(saved.log).toHaveLength(1)
  expect(saved.mistakes).toEqual({})
})
