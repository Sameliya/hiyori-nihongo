import { expect, type Page } from '@playwright/test'
export interface Measurement {
  symbol: string
  ms: number
  clip: number
  played: boolean
  rate: number
  peak: number
  hash: string
}
declare global {
  interface Window {
    kanaPlayLog: Measurement[]
  }
}
export async function observeKana(page: Page) {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play
    const ctx = new OfflineAudioContext(1, 24000, 24000)
    const native = URL.createObjectURL.bind(URL)
    const mediaBlobs = new Map<string, Blob>()
    URL.createObjectURL = function (value) {
      const url = native(value)
      if (value instanceof Blob && value.type === 'audio/mpeg') mediaBlobs.set(url, value)
      return url
    }
    window.kanaPlayLog = []
    HTMLMediaElement.prototype.play = function () {
      const actual = play.call(this)
      const symbol = document.querySelector('.kana-face span')?.textContent ?? ''
      if (!this.src.startsWith('blob:') || !symbol) return actual
      const media = this
      const captured = mediaBlobs.get(media.src)
      if (!captured) throw Error('No recorded Blob for ' + symbol)
      mediaBlobs.delete(media.src)
      const bytes = captured.arrayBuffer()
      void Promise.all([actual, bytes]).then(async ([, buffer]) => {
        const digest = await crypto.subtle.digest('SHA-256', buffer)
        const hash = [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, '0')).join('')
        const channel = await ctx.decodeAudioData(buffer)
        const data = channel.getChannelData(0)
        let peak = 0
        for (const x of data) peak = Math.max(peak, Math.abs(x))
        const near = (x: number) => Math.abs(x) > peak * 0.03
        const ms = (1000 * (data.findLastIndex(near) - data.findIndex(near) + 1)) / channel.sampleRate
        window.kanaPlayLog.push({
          symbol,
          ms: +ms.toFixed(2),
          clip: Math.round(channel.duration * 1000),
          played: !media.paused,
          rate: media.playbackRate,
          peak: +peak.toFixed(3),
          hash,
        })
      })
      return actual
    }
  })
  await page.goto('/#kana')
  await expect(page.locator('.status-dot')).toHaveClass(/ready/, { timeout: 30000 })
  await page.context().setOffline(true)
}
export async function playGlyph(page: Page, glyph: string) {
  await page.locator('.kana-rows').getByRole('button', { name: glyph, exact: true }).click()
  await expect(page.locator('.kana-face span').first()).toHaveText(glyph)
  const n = await page.evaluate(() => window.kanaPlayLog.length)
  await page.getByRole('button', { name: '听发音', exact: true }).click()
  await page.waitForFunction((n) => window.kanaPlayLog.length > n, n, { timeout: 5000 })
  const item = await page.evaluate(() => window.kanaPlayLog.at(-1)!)
  expect(item.symbol).toBe(glyph)
  expect(item.played).toBeTruthy()
  expect(item.peak).toBeGreaterThan(0.07)
  expect(item.rate).toEqual(1)
  return item
}
