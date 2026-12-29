import { quietMedia } from './quiet-media.mjs'
/** Race two live app tabs. Record only non-sensitive field presence and revisions. */
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import { readFileSync as readReleaseFile } from 'node:fs'
const release = createHash('sha256').update(readReleaseFile('dist/sw.js')).digest('hex').slice(0, 16)
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const folder = process.argv[2] || 'docs/evidence/tab-sync'
const rounds = Number(process.argv[3] || 20)
mkdirSync(folder, { recursive: true })
const b = await chromium.launch()
const ctx = await b.newContext({
  baseURL: 'http://127.0.0.1:' + (Number(process.env.HIYORI_PORT) || 5198),
})
const observations = []
await quietMedia(ctx)
const one = await ctx.newPage(),
  two = await ctx.newPage()
for (const p of [one, two]) p.setDefaultTimeout(11000)
const read = (page) =>
  page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('hiyori.v1') || '{}')
    return {
      rev: s.revision,
      day: s.day,
      flags: s.furigana,
      left: s.drafts?.['listen:0:1'],
      right: s.drafts?.['listen:0:95'],
    }
  })
const answer = (page) => page.locator('.unit .jp-input textarea')
const sample = async (n, mode) => {
  const [a, b] = await Promise.all([read(one), read(two)])
  const left = await answer(one).inputValue()
  const right = mode === 'drafts' ? await answer(two).inputValue() : ''
  const success =
    a.left === 'わたしはりんです。' + n &&
    b.left === a.left &&
    left === a.left &&
    (mode !== 'drafts' || (a.right === '十一秒。' + n && a.right === b.right && a.right === right))
  observations.push({ n, mode, left, right, a, b, success })
}
try {
  await one.goto('/#lesson/1/1')
  await one.locator('.status-dot.ready').waitFor({ timeout: 12000 })
  await two.goto('/#lesson/95/3')
  for (let n = 1; n <= rounds; n++) {
    const button = two.getByRole('button', { name: /^注音(开|关)$/ })
    await Promise.all([answer(one).fill('わたしはりんです。' + n), button.click()])
    await one.waitForTimeout(130)
    await sample(n, 'toggle')
  }
  await two.goto('/#lesson/95/1')
  for (let n = rounds + 1; n <= rounds * 2; n++) {
    await Promise.all([answer(one).fill('わたしはりんです。' + n), answer(two).fill('十一秒。' + n)])
    await one.waitForTimeout(130)
    await sample(n, 'drafts')
  }
  await Promise.all([one.reload(), two.reload()])
  await answer(one).waitFor()
  await answer(two).waitFor()
  await sample(rounds * 2, 'drafts')
  const fail = observations.filter((o) => !o.success)
  console.log(observations.length, 'observations,', fail.length, 'failures', fail.slice(0, 1))
  assert.equal(fail.length, 0)
} finally {
  writeFileSync(
    folder + '/metadata.json',
    JSON.stringify(
      {
        release,
        browser: b.version(),
        time: new Date().toISOString(),
        observations: observations.length,
        failures: observations.filter((r) => !r.success).length,
      },
      null,
      2,
    ),
  )
  writeFileSync(folder + '/tabs.json', JSON.stringify(observations, null, 2))
  await b.close()
}
