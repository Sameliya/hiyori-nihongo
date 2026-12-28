import { test, expect, artifact } from '../../observe'
import { writeFileSync } from 'node:fs'
import { observeKana, playGlyph, type Measurement } from './capture'
test('C 两套文字的 219 张字卡 · 浏览器原速实际解码与相对峰值发声时段', async ({ page }) => {
  await observeKana(page)
  const samples: Measurement[] = []
  for (const script of ['平假名', '片假名']) {
    await page.getByRole('button', { name: script, exact: true }).click()
    for (const group of ['清音与拨音', '浊音与半浊音', '拗音', '特殊拍']) {
      await page.getByRole('button', { name: group, exact: true }).click()
      const glyphs = await page.locator('.kana-rows button span').allTextContents()
      for (const glyph of glyphs) samples.push(await playGlyph(page, glyph))
    }
  }
  const tooShort = samples.filter((s) => s.ms < (/^(?:ん|ン|っ|ッ|ー)$/.test(s.symbol) ? 200 : 130))
  const pairs = samples
    .filter((x) => /^[ぁ-ゖ]+$/.test(x.symbol))
    .map((s) => {
      const kata = [...s.symbol].map((k) => String.fromCodePoint(k.codePointAt(0)! + 96)).join('')
      return { h: s.symbol, k: kata, equal: samples.find((t) => t.symbol === kata)?.hash === s.hash }
    })
  writeFileSync(
    artifact('C9-played-219.json'),
    JSON.stringify({ total: samples.length, tooShort, pairs, samples }, null, 2),
  )
  expect(samples).toHaveLength(220)
  const shared = samples.filter((s) => s.symbol === 'ー')
  expect(shared).toHaveLength(2)
  expect(shared[0].hash).toBe(shared[1].hash)
  expect(new Set(samples.map((s) => s.symbol)).size).toEqual(219)
  expect(pairs).toHaveLength(109)
  expect(pairs.filter((p) => !p.equal)).toEqual([])
  expect(tooShort.map((t) => [t.symbol, t.ms])).toEqual([])
})
