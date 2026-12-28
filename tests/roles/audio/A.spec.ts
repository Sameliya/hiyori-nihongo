import { test, expect, record } from '../../observe'
import { observeKana, playGlyph } from './capture'
test('A 五元音与拨音 · 断网播放到自然结束，短元音和词内拨音仍可听清', async ({ page }) => {
  await observeKana(page)
  const samples = []
  for (const glyph of ['あ', 'い', 'う', 'え', 'お', 'ん']) {
    const row = await playGlyph(page, glyph)
    await expect(page.getByRole('button', { name: '听发音', exact: true })).toBeVisible()
    samples.push(row)
    expect.soft(row.ms, glyph).toBeGreaterThanOrEqual(glyph === 'ん' ? 200 : 130)
  }
  await expect(page.locator('.kana-how')).toContainText('第二拍')
  await record(page, 'A9-vowels', { samples })
})
