import { test, expect, record } from '../../observe'

test('C13 窄屏逐课检查双语试听的行宽及周战和模考入口', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('.status-dot')).toHaveClass(/ready/, { timeout: 40000 })
  await context.setOffline(true)
  const all = []
  for (const width of [320, 371, 390, 655, 656, 700, 701, 960, 1440]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 1000 })
    const list = await page.evaluate(async () => {
      const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      const take = (s: string) => document.querySelector<HTMLElement>(s)!
      await document.fonts.ready
      await frame()
      await frame()
      const checks = []
      for (let day = 1; day <= 100; day++) {
        location.hash = 'map/' + day
        for (let i = 0; i < 18; i++) {
          await frame()
          if (Number(take('.active-pin .pin').textContent) === day) break
        }
        const ticket = take('.ticket'),
          line = take('.ticket-line')
        const article = take('.ticket-body'),
          text = take('.ticket-line p[lang]'),
          narration = take('.ticket-line .sound')
        const button = take('.start-lesson')
        const labels = Array.from(ticket.querySelectorAll<HTMLElement>('.ticket-actions .link'))
        const narrow =
          article.clientWidth -
          parseFloat(getComputedStyle(article).paddingLeft) -
          parseFloat(getComputedStyle(article).paddingRight) -
          line.clientWidth
        const metrics = ticket.querySelector('.ticket-stats')!.getBoundingClientRect()
        const expectedLinks = Number(day % 7 === 0) + Number([15, 35, 60, 85, 100].includes(day))
        const elements = [
          ...labels,
          button,
          line,
          take('.ticket-stats'),
          take('.ticket-body h2'),
          take('.ticket-goal'),
          take('.ticket-ordinal'),
          take('.ticket-stamp'),
        ]
        const problems = []
        for (const [i, a] of elements.entries()) {
          const box = a.getBoundingClientRect()
          if (!box.width || !box.height || box.right > innerWidth + 0.5 || box.left < -0.5)
            problems.push('clipped ' + a.className)
          for (const b of elements.slice(i + 1)) {
            const rect = b.getBoundingClientRect()
            if (
              Math.min(rect.right, box.right) - Math.max(rect.left, box.left) > 0.75 &&
              Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top) > 0.75
            )
              problems.push(a.className + ' / ' + b.className)
          }
        }
        if (Number(take('.active-pin .pin').textContent) !== day) problems.push('selection')
        if (narrow > 1 || text.clientWidth < 170 || line.scrollWidth > line.clientWidth + 1)
          problems.push('narrow')
        if (
          narration.offsetWidth < 32 ||
          !text.innerText ||
          !line.querySelector('p:not([lang])')?.textContent
        )
          problems.push('line')
        if (labels.length !== expectedLinks || !metrics.width) problems.push('link')
        checks.push({
          day,
          width: innerWidth,
          available: text.clientWidth,
          unused: narrow,
          links: labels.length,
          problems,
        })
      }
      return checks
    })
    all.push(...list)
    if (width === 320 || width === 390) {
      await page.goto('/#map/95')
      await expect(page.locator('.ticket-ordinal')).toContainText('95')
      await page.locator('.ticket').evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await record(page, 'C13-line-' + width, list[94])
      await page.goto('/#map/35')
      await expect(page.locator('.ticket-ordinal')).toContainText('35')
      await page.locator('.ticket').evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await record(page, 'C13-links-' + width, list[34])
    }
  }
  const issues = all.filter((check) => check.problems.length > 0)
  await record(page, 'C13-mobile', { checks: all.length, failed: issues.length, all })
  expect(all).toHaveLength(900)
  expect(issues.slice(0, 5)).toEqual([])
})
