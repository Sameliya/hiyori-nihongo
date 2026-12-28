import { test, expect, artifact } from '../../observe'
import { writeFileSync, readFileSync } from 'node:fs'
import { type Course } from '../../../src/lib/course'
test('C 100 张站票逐课核对标题、课程引文、试听原句和中文', async ({ page }) => {
  const rows = JSON.parse(readFileSync('public/library.json', 'utf8')).courses as Course[]
  await page.goto('/')
  await page.locator('.landscape').waitFor()
  const checked = await page.evaluate(async () => {
    const out = []
    for (let i = 1; i <= 100; i++) {
      location.hash = 'map/' + i
      for (let frame = 0; frame < 20; frame++) {
        await new Promise(requestAnimationFrame)
        if (Number(document.querySelector('.ticket-ordinal')?.textContent?.match(/\d+/)?.[0]) === i) break
      }
      const content = (s: string) => document.querySelector(s)?.textContent?.trim() || ''
      out.push({
        day: i,
        title: content('.ticket-body h2'),
        goal: content('.ticket-goal'),
        jp: content('.ticket-line [lang=ja]'),
        zh: content('.ticket-line p:last-child'),
      })
    }
    return out
  })
  writeFileSync(artifact('C11-stops.json'), JSON.stringify(checked, null, 2))
  expect(checked).toEqual(
    rows.map((c) => ({
      day: c.day,
      title: c.title,
      goal: c.goal,
      jp: c.listen[0].jp,
      zh: c.listen[0].zh,
    })),
  )
  expect(new Set(checked.map((c) => c.goal)).size).toBe(100)
})
