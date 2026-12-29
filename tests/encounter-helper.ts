// The solution is chosen by visible text. Do not depend on the runtime's
// shuffled index or write a receipt directly into the browser.
import { expect, type Locator, type Page } from '@playwright/test'

const firstEvidence: Record<number, string> = {
  3: 'いいえ、地図は私のです。',
  4: '黒い猫の写真',
  5: 'バスで',
  6: '朝ご飯は六時半ですね。',
  8: 'どこではがきを買いますか。',
  9: '静かなら',
  10: '海の絵を見ました。',
  11: '明日はどうですか。',
}

async function touchDrag(page: Page, paper: Locator, source: Locator) {
  const clip = paper.locator('.proof-attach')
  await paper.evaluate(async (el) => {
    await document.fonts.ready
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  })
  const point = (item: Locator) =>
    item.evaluate((el) => {
      const r = el.getBoundingClientRect()
      const x = Math.round(r.x + r.width / 2),
        y = Math.round(r.y + r.height / 2)
      if (!el.contains(document.elementFromPoint(x, y))) throw Error('核对纸条或夹子被挡住')
      return { x, y }
    })
  const session = await page.context().newCDPSession(page)
  try {
    const grip = source.locator('.proof-grip')
    const from = await point(grip)
    for (const type of ['touchCancel', 'touchEnd'] as const) {
      expect(await point(grip)).toEqual(from)
      const to = await point(clip)
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
      for (let step = 1; step <= 6; step++) {
        const x = from.x + ((to.x - from.x) * step) / 6
        const y = from.y + ((to.y - from.y) * step) / 6
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
      }
      await expect(source).toHaveClass(/lifting/)
      await expect(clip).toHaveClass(/receiving/)
      await session.send('Input.dispatchTouchEvent', { type, touchPoints: [] })
      if (type === 'touchCancel') {
        await expect(clip).not.toHaveClass(/receiving/)
        await expect(source).not.toHaveClass(/lifting/)
        expect(await point(grip)).toEqual(from)
        await expect(source).toHaveAttribute('aria-pressed', 'false')
        await expect(clip).toBeDisabled()
      }
    }
  } finally {
    await session.detach()
  }
}

export async function fileSlip(page: Page, clue: string | number, touch: boolean | 'drag' = true) {
  const paper = page.locator('.encounter-proof')
  const value = typeof clue === 'string' ? clue : firstEvidence[clue]
  expect(value).toBeTruthy()
  await expect(paper).toBeVisible()
  await expect(page.locator('.scene-controls button:enabled')).toHaveCount(0)
  const target = paper.locator('.proof-fragment').filter({ has: page.getByText(value, { exact: true }) })
  await expect(target).toHaveCount(1)
  if (touch === 'drag') await touchDrag(page, paper, target)
  else {
    const press = (el: Locator) => (touch ? el.tap() : el.click())
    await press(target)
    await expect(target).toHaveAttribute('aria-pressed', 'true')
    await press(paper.locator('.proof-attach'))
  }
  await expect(paper).toHaveCount(0)
  await expect(page.locator('.encounter-saved [lang=ja]')).toHaveText(value)
  await expect(page.locator('.scene-controls button:enabled').first()).toBeVisible()
}
