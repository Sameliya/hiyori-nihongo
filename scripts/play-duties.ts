import { readRecord } from '../src/lib/domains'
import { quiet, quietMedia } from './quiet-media.mjs'
// On a loopback production server, take all 17 shifts and all 17 next-day
// calls. The clock jumps only between rounds. By default the media events
// are simulated, so this check assesses the workflow and scoring only.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium, webkit, expect, type Locator } from '@playwright/test'
import { chapters } from '../src/story/chapters'
import { dutyKey, readDuty, credit, type Assignment } from '../src/duty/record'
import type { Profile } from '../src/lib/profile'
const baseURL = 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5196)
const small = process.argv.includes('--compact')
const engine = process.argv.includes('--webkit') ? webkit : chromium
const browser = await engine.launch()
const context = await browser.newContext({
  baseURL,
  hasTouch: true,
  isMobile: true,
  locale: 'zh-CN',
  reducedMotion: 'reduce',
  viewport: small ? { width: 320, height: 568 } : { width: 390, height: 844 },
})
await quietMedia(context)
const page = await context.newPage()
const papers = chapters.map(
  ({ id }) => JSON.parse(readFileSync('content/duty/' + id + '.json', 'utf8')) as Assignment,
)
const errors: string[] = []
page.setDefaultTimeout(12000)
page.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname)
})
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
const tap = async (locator: Locator) => {
  await locator.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await locator.tap()
}
const press = (label: string) => tap(page.getByRole('button', { name: label, exact: true }))
const save = () => page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1') || '{}') as Profile)
const scan = async () => {
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    0,
    page.url(),
  )
  assert.deepEqual(errors, [])
}
const now = Date.now()
let recorded = 0
async function open(q: Assignment) {
  const item = page.locator('.duty-row').filter({ hasText: q.title })
  await tap(item)
  await expect(page.locator('.duty-page h1')).toHaveText(q.title)
  await scan()
}
const legacyCalls = JSON.parse(readFileSync('public/duty-voice/index.json', 'utf8'))
const voicedCalls = JSON.parse(readFileSync('public/vertex-voice/index.json', 'utf8'))
async function hear(q: Assignment, index: 0 | 2) {
  const key = 'duty:' + q.id + (index === 0 ? ':call' : ':later')
  const [, bytes] = (['hakata', 'unzen'].includes(q.id) ? voicedCalls : legacyCalls)[key]
  await press('听录音')
  await expect(page.locator('.duty-phone small')).toHaveText('听完了，试试自己作答。', { timeout: 90000 })
  const log = await page.evaluate(() => (window as Window & { playedDuty?: number[] }).playedDuty ?? [])
  assert.equal(log[recorded++], bytes, q.id)
  await scan()
}
async function choice(q: Assignment, index: 0 | 1) {
  const v = index === 0 ? q.call : q.desk
  const correct = v.options[v.correct]
  const el = page
    .locator('.duty-actions button')
    .filter({ has: page.getByText(correct, { exact: true }) })
  await tap(el)
  await expect(el).toHaveAttribute('aria-pressed', 'true')
  await press(index === 0 ? '照这个办' : '交给下一班')
  await expect(page.locator('.duty-reply h3')).toHaveText('交接无误')
}
try {
  // A passive observer checks the real URL, pack range and end event.
  await page.addInitScript(() => {
    const blobs = new Map<string, number>()
    const create = URL.createObjectURL.bind(URL)
    URL.createObjectURL = (object) => {
      const url = create(object)
      if (object instanceof Blob && object.type === 'audio/mpeg') blobs.set(url, object.size)
      return url
    }
    const ended: number[] = []
    Object.assign(window, { playedDuty: ended })
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      const src = this.src
      this.addEventListener(
        'ended',
        () => {
          if (this.playbackRate === 1 && blobs.has(src)) ended.push(blobs.get(src)!)
        },
        { once: true },
      )
      return play.call(this)
    }
  })
  await context.clock.setFixedTime(now)
  await page.goto('/#duty')
  await expect(page.locator('.status-dot')).toHaveClass(/ready/)
  for (const q of papers) {
    await open(q)
    await press('存好本班和录音')
    await expect(page.getByRole('button', { name: '值班材料已存好' })).toBeDisabled({ timeout: 20000 })
    await tap(page.locator('.duty-intro .post-primary'))
    await hear(q, 0)
    await choice(q, 0)
    await press('拆开来信')
    for (const n of q.desk.proof) {
      const el = page.locator('.duty-passage').nth(n)
      await tap(el)
      await expect(el).toHaveAttribute('aria-pressed', 'true')
    }
    await choice(q, 1)
    await press('合上交接簿')
    await expect(page.locator('.duty-wait')).toBeVisible()
    await scan()
    await press('值班簿')
    console.log('Handed over', q.id)
  }
  await context.setOffline(true)
  await context.clock.setFixedTime(now + 86400000)
  await page.reload()
  recorded = 0
  await expect(page.locator('.duty-row.later:enabled')).toHaveCount(papers.length)
  for (const q of papers) {
    await open(q)
    await hear(q, 2)
    const answer = q.later.accept.find((s) => /^[ぁ-ゖー]+$/.test(s))!
    assert(answer)
    await page.getByLabel('交接簿填空').fill(answer)
    await press('写进交接簿')
    await expect(page.locator('.duty-reply h3')).toHaveText('写好了')
    await press('收下回信')
    await expect(page.locator('.duty-receipt')).toContainText(q.end)
    await scan()
    await press('值班簿')
    console.log('Returned offline', q.id)
  }
  await page.reload()
  await expect(page.locator('.duty-row.done')).toHaveCount(papers.length)
  await expect(page.locator('.duty-tally dd')).toHaveText(['17 / 17', '17 / 17', '17 / 17'])
  const final = await save()
  for (const q of papers) {
    const r = readDuty(readRecord(final, dutyKey(q.id)), q)
    assert(r && r.cards.length === 3 && r.cards.every((c) => c.closed && credit(c)))
  }
  assert.equal(final.scores.length, 0)
  assert.equal(Object.keys(final.steps).length, 0)
  await scan()
  const target = process.env.HIYORI_DUTY_STATE
  if (target) writeFileSync(target, JSON.stringify(await context.storageState()), { mode: 0o600 })
  console.log(
    'Passed 17 shifts, 34 ' +
      (quiet ? 'simulated' : 'native') +
      ' audio endings, 17 offline callbacks and reload',
  )
} catch (e) {
  console.error(new URL(page.url()).hash, errors, (await page.locator('body').innerText()).slice(-480))
  throw e
} finally {
  await browser.close()
}
