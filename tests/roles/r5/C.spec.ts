import { test, expect, record } from '../../observe'
test('C 五地支线要有独立可完成的文化情境和反馈', async ({ page }) => {
  await page.goto('/')
  await page.locator('.map-scene').waitFor()
  await record(page, 'C5-side-map')
  const side = page.getByRole('button', { name: /支线/ }).first()
  expect.soft(await side.count()).toBeGreaterThan(0)
  if (!(await side.count())) return
  const scenes = []
  for (const n of [1, 16, 36, 61, 86]) {
    await page.goto('/#map/' + n)
    await expect(page.locator('.ticket-ordinal')).toContainText(String(n).padStart(2, '0'))
    await side.click()
    const dialog = page.getByRole('dialog')
    const scene = await dialog.innerText()
    scenes.push(scene)
    const choices = dialog.locator('.answer-grid button')
    expect(await choices.count()).toBeGreaterThanOrEqual(3)
    await choices.first().click()
    await expect(dialog.locator('.feedback')).toBeVisible()
    await record(page, 'C5-side-' + n, { scene })
    await page.keyboard.press('Escape')
  }
  expect(new Set(scenes).size).toBe(5)
})
