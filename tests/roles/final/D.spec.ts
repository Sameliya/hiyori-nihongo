import { test, expect, artifact } from '../../observe'
import { writeFileSync } from 'node:fs'
test('D 100 天 × 七种视口 · 关卡、首领、导航与角色碰撞检查', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('.map-paper')).toBeVisible()
  const full = []
  for (const [width, height] of [
    [320, 740],
    [390, 844],
    [768, 1024],
    [928, 768],
    [1024, 810],
    [1280, 780],
    [1440, 930],
  ]) {
    await page.setViewportSize({ width, height })
    const check = await page.evaluate(async () => {
      const rows = []
      async function frame() {
        return new Promise<number>((r) => requestAnimationFrame(r))
      }
      for (let day = 1; day <= 100; day++) {
        location.hash = 'map/' + day
        for (let i = 0; i < 12; ++i) {
          await frame()
          if (
            document
              .querySelector('.active-pin button')
              ?.getAttribute('aria-label')
              ?.startsWith('Day ' + String(day).padStart(2, '0') + ' ')
          )
            break
        }
        await frame()
        const elements = [
          ...document.querySelectorAll<HTMLElement>(
            '.pin,.pin-shiba,.region-tag,.boss-tag,.zoom-tools,.map-range,.locate',
          ),
        ].filter((el) => el.offsetWidth && getComputedStyle(el).visibility !== 'hidden')
        const pairs = []
        for (let i = 0; i < elements.length; ++i) {
          const a = elements[i],
            ra = a.getBoundingClientRect()
          for (const b of elements.slice(i + 1)) {
            if (a.closest('.pin-wrap') && a.closest('.pin-wrap') === b.closest('.pin-wrap')) continue
            const rb = b.getBoundingClientRect()
            const area =
              Math.max(0, Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)) *
              Math.max(0, Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left))
            if (area > 10) pairs.push([a.className, b.className, Math.round(area)])
          }
        }
        rows.push({
          day,
          active: document.querySelector('.active-pin button')?.textContent,
          dog: elements.some((el) => el.tagName === 'IMG'),
          pairs,
          overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
          layoutOverflow:
            document.documentElement.scrollWidth - document.documentElement.getBoundingClientRect().width,
        })
      }
      return rows
    })
    full.push({ width, height, check })
    const failures = check.filter(
      (v) => v.pairs.length || v.overflow || v.layoutOverflow || !v.dog || Number(v.active) !== v.day,
    )
    expect.soft(failures, '碰撞、文字越界、错位或旅伴不可见 · ' + width).toEqual([])
  }

  writeFileSync(artifact('D8-map-700.json'), JSON.stringify(full))
  expect(full.flatMap((r) => r.check).length).toBe(700)
})
