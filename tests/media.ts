import type { Page, Locator } from '@playwright/test'
import { expect } from '@playwright/test'

// WebKit handles object URLs entirely inside the page. It need not report an
// HTTP response for those URLs. Inspect the blob and its actual metadata.
// In quiet mode the playing event is simulated by the test harness.
export async function listenForMP3(page: Page, trigger: Locator) {
  const index = await page.evaluate(() => {
    type Clip = { type: string; bytes: number; seconds: number }
    const inspect = window as Window & { observedMP3s?: Clip[] }
    if (!inspect.observedMP3s) {
      const history: Clip[] = []
      inspect.observedMP3s = history
      const files = new Map<string, [string, number]>()
      const create = URL.createObjectURL.bind(URL)
      URL.createObjectURL = (obj) => {
        const url = create(obj)
        if (obj instanceof Blob) files.set(url, [obj.type, obj.size])
        return url
      }
      const revoke = URL.revokeObjectURL.bind(URL)
      URL.revokeObjectURL = (url) => {
        files.delete(url)
        return revoke(url)
      }
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        this.addEventListener(
          'playing',
          () => {
            const clip = files.get(this.currentSrc)
            if (clip) history.push({ type: clip[0], bytes: clip[1], seconds: this.duration })
          },
          { once: true },
        )
        return play.call(this)
      }
    }
    return inspect.observedMP3s.length
  })
  await trigger.tap()
  await expect
    .poll(
      () =>
        page.evaluate((i) => {
          const clip = (
            window as Window & { observedMP3s?: { type: string; bytes: number; seconds: number }[] }
          ).observedMP3s?.[i]
          return (
            !!clip &&
            clip.type === 'audio/mpeg' &&
            clip.bytes > 100 &&
            Number.isFinite(clip.seconds) &&
            clip.seconds > 0
          )
        }, index),
      { timeout: 10000, message: 'The local MP3 must expose metadata and raise the playback event' },
    )
    .toBe(true)
}
