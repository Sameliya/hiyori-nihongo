import { test, expect, artifact } from '../observe'
import { writeFileSync } from 'node:fs'
import { readSources } from '../../scripts/parse'
import { gradeSections } from '../../src/lib/exam'
import type { Profile } from '../../src/lib/profile'
test('地图放大后可用键盘返回站点，小屏画板整笔可达', async ({ page }) => {
  const measurements = []
  for (const [width, height] of [
    ...(process.env.HIYORI_MOBILE === '1' ? [] : [[1440, 900]]),
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height })
    await page.goto('/#map')
    const icon = (name: string) => page.getByRole('button', { name, exact: true }).first()
    await expect(page.locator('.main-nav>button:visible')).toHaveCount(4)
    await expect(page.locator('.ticket rt')).toHaveText('わたし')
    const button = await page.locator('.start-lesson').boundingBox(),
      ticket = await page.locator('.ticket').boundingBox()
    expect(button!.width / ticket!.width).toBeGreaterThan(0.82)
    const original = await page.locator('.landscape').evaluate((el) => getComputedStyle(el).filter)
    await icon('下一段路线').click()
    await expect(page.locator('.ticket-ordinal')).toContainText('第 08 课')
    expect(await page.locator('.landscape').evaluate((el) => getComputedStyle(el).filter)).not.toBe(
      original,
    )
    await icon('上一段路线').click()
    for (let n = 0; n < 3; n++) await icon('放大地图').click()
    await page.locator('.map-controls .locate').focus()
    let stations = 0
    for (let j = 0; j < 14; j++) {
      await page.keyboard.press('Shift+Tab')
      const active = await page.evaluate(async () => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const el = document.activeElement!
        if (!el.matches('.pin,.boss-tag')) return null
        const rect = el.getBoundingClientRect(),
          area = el.closest('.terrain')!.getBoundingClientRect()
        const x = rect.x + rect.width / 2,
          y = rect.y + rect.height / 2
        return {
          name: el.textContent,
          inside: x >= area.left && x <= area.right && y >= area.top && y <= area.bottom,
          accessible: el.contains(document.elementFromPoint(x, y)),
        }
      })
      if (active) {
        stations++
        expect(active, JSON.stringify({ width, j, active })).toMatchObject({
          inside: true,
          accessible: true,
        })
      }
    }
    expect(stations).toBeGreaterThanOrEqual(3)
    await page.goto('/#kana')
    await icon('手写').click()
    await page.locator('canvas').first().waitFor()
    const strokes = await page.locator('.ink path[data-stroke]').evaluateAll(async (nodes) => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return nodes.map((node) => {
        const path = node as SVGPathElement
        let reachable = 0
        for (let i = 0; i < 100; i++) {
          const p = path
            .getPointAtLength((path.getTotalLength() * i) / 99)
            .matrixTransform(path.getScreenCTM()!)
          if (document.elementFromPoint(p.x, p.y)?.matches('.ink canvas')) reachable++
        }
        return reachable
      })
    })
    expect(strokes).toEqual([100, 100, 100])
    measurements.push({ width, stations, reachableStrokeSamples: strokes })
  }
  writeFileSync(artifact('focus-ink.json'), JSON.stringify(measurements, null, 2))
})
test('模考记录根据两次真实作答重算分项，缺样本不外推', async ({ page }) => {
  const qs = readSources().papers.N1
  const click = (label: string) => page.getByRole('button', { name: label, exact: true }).first().click()
  await page.goto('/#exam/N1')
  for (const count of [1, 4]) {
    if (count > 1) await page.goto('/#exam/N1')
    await click('自由练习')
    for (let i = 0; i < count; i++) {
      if (i) await click('下一题')
      await page.locator('.answer').filter({ hasText: qs[i].answers[0] }).first().click()
    }
    await click('交卷')
    await click('确认交卷')
    await expect(page.getByTestId('score')).toBeVisible()
  }
  const scores = await page.evaluate(
    () => (JSON.parse(localStorage.getItem('hiyori.v1')!) as Profile).scores,
  )
  expect(scores.map((s) => s.right)).toEqual([4, 1])
  await page.locator('.header-actions .streak').click()
  await expect(page.locator('dialog .radar svg')).toBeVisible()
  const records = page.locator('.past-paper')
  await expect(records).toHaveCount(2)
  const parts = scores.map(
    (s) =>
      gradeSections(
        'N1',
        qs.map((q) => q.bank),
        s.sitting.answers,
      ).parts,
  )
  for (let i = 0; i < 2; i++)
    for (const [j, part] of parts[i].entries())
      await expect(records.nth(i).locator('.past-part').nth(j).locator('b')).toHaveText(
        part.points + ' / ' + part.max,
      )
  expect(await records.first().locator('.past-part').first().innerText()).toContain(
    '+' + (parts[0][0].points - parts[1][0].points),
  )
  await expect(page.locator('.growth')).not.toContainText(/外推|预测|估分|下次约/)
  await records
    .last()
    .getByRole('button', { name: /看解析/ })
    .click()
  await expect(page.getByTestId('score')).toHaveText(scores[1].score + ' / 180')
  writeFileSync(
    artifact('growth-parts.json'),
    JSON.stringify({ answers: scores.map((s) => s.right), parts }, null, 2),
  )
})
