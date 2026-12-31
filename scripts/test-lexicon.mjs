import { quiet, quietMedia } from './quiet-media.mjs'
import { chromium, expect } from '@playwright/test'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'

const url = process.argv[2] || 'http://127.0.0.1:5198/'
const folder = process.argv[3] || 'docs/evidence/lexicon'
mkdirSync(folder, { recursive: true })
const audioEvidence = JSON.parse(readFileSync('docs/evidence/lexicon/voice.json', 'utf8')).examples
const result = {
  media: quiet ? 'simulated' : 'native',
  checked: new Date().toISOString(),
  origin: url,
  queries: [],
  cards: [],
  kana: [],
  playback: [],
  failures: [],
}
const browser = await chromium.launch({ headless: true })
const ctx = await browser.newContext({ viewport: { width: 1366, height: 875 } })
await quietMedia(ctx)
const page = await ctx.newPage()
page.setDefaultTimeout(6500)
page.on('pageerror', (e) => result.failures.push(e.message))
page.on('response', (r) => {
  if (r.status() >= 400) result.failures.push([r.status(), r.url().split('/').pop()])
})
// Measure real file metadata, and label UI-only runs in the report.
await page.addInitScript(() => {
  const onPlay = HTMLMediaElement.prototype.play
  window.playStarts = []
  HTMLMediaElement.prototype.play = function (...args) {
    this.addEventListener(
      'playing',
      () => window.playStarts.push({ src: this.src.split(':')[0], duration: this.duration }),
      { once: true },
    )
    return onPlay.apply(this, args)
  }
})
const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
async function heard(el, label) {
  const count = await page.evaluate(() => window.playStarts.length)
  await el.click()
  await page.waitForFunction((n) => window.playStarts.length > n, count)
  const obs = await page.evaluate(() => window.playStarts.at(-1))
  expect(obs.src).toBe('blob')
  expect(obs.duration).toBeGreaterThan(0.2)
  const sample = Object.keys(audioEvidence).find((key) => key === label || key.startsWith(label + '・'))
  if (sample) expect(Math.abs(obs.duration - audioEvidence[sample].seconds)).toBeLessThan(0.002)
  result.playback.push({ label, ...obs })
}
async function snap(name) {
  await page.screenshot({ path: folder + '/' + name + '.jpg', quality: 81, animations: 'disabled' })
}
try {
  await page.goto(url)
  await button('查词').click()
  const dialog = page.getByRole('dialog', { name: '日中词典' })
  const input = dialog.getByLabel('查词内容')
  const first = dialog.locator('.word-card').first()
  for (const [q, w, read, accent, meaning] of [
    ['はし', '橋', 'はし', '2 型', '桥'],
    ['hashi', '橋', 'はし', '2 型', '桥'],
    ['かわ', '川', 'かわ', '2 型', '河'],
    ['kawa', '川', 'かわ', '2 型', '河'],
    ['三', '三', 'さん', '0 型', '三'],
    ['手紙', '手紙', 'てがみ', '0 型', '信'],
    ['い', 'い', 'い', null, '平假名'],
    ['わ', 'わ', 'わ', null, '平假名'],
    ['結婚式', '結婚式', 'けっこんしき', '3 型', '婚礼'],
    ['何', '何', 'なに', '1 型', '什么'],
    ['開く', '開く', 'あく', '0 型', '打开'],
    ['市場', '市場', 'いちば', '1 型', '市'],
    ['今日', '今日', 'きょう', '1 型', '今天'],
    ['喫茶店', '喫茶店', 'きっさてん', '0 型（也读 3 型）', '咖啡馆'],
    ['見つける', '見つける', 'みつける', '0 型', '找到'],
  ]) {
    await input.fill(q)
    await expect(first.locator('.word-heading button').first()).toHaveAttribute('aria-label', '朗读' + w)
    if (accent != null) {
      await expect(first.locator('.pitch>span')).toHaveText(read)
      await expect(first.locator('.pitch b')).toHaveText(accent)
    } else await expect(first.locator('.word-term')).toContainText(read + '（假名）')
    await expect(first.locator('.word-detail')).toContainText(meaning)
    const top = await first.innerText()
    expect(top).not.toMatch(/みい|てがん|粗俗|脏话/)
    const alternatives = await dialog
      .locator('.word-card .pitch')
      .evaluateAll((nodes) => nodes.map((el) => el.textContent))
    if (q === '開く') expect(alternatives.join(' ')).toContain('ひらく')
    if (q === '市場') expect(alternatives.join(' ')).toContain('しじょう')
    if (q === '今日') expect(alternatives.join(' ')).toContain('こんにち')
    result.queries.push({ q, top, alternatives: alternatives.slice(0, 3) })
    if (q === 'hashi') await snap('homophones')
    if (q === '見つける' || q === '結婚式') await heard(button('朗读' + w, first), q)
  }
  await ctx.setOffline(true)
  await heard(button('朗读見つける', first), '已加载词头断网重播')
  await ctx.setOffline(false)
  await page.keyboard.press('Escape')
  await button('从第 1 站出发 已经认识假名').click()
  for (const [day, w, read, a] of [
    [8, '喫茶店', 'きっさてん', '0 型（也读 3 型）'],
    [34, 'おっしゃる', 'おっしゃる', '3 型'],
  ]) {
    await page.getByLabel('跳转课程').selectOption(String(day))
    await expect(page.getByLabel('跳转课程')).toHaveValue(String(day))
    await expect(page.getByRole('heading', { name: /^本站词语 （\d+ 个）$/ })).toBeVisible()
    const more = page.getByRole('button', { name: /^展开其余/ })
    if (await more.count()) await more.click()
    const card = page
      .locator('.word-card')
      .filter({ has: button('朗读' + w) })
      .first()
    await expect(card.locator('.pitch>span')).toHaveText(read)
    await expect(card.locator('.pitch b')).toHaveText(a)
    await card.scrollIntoViewIfNeeded()
    result.cards.push({ day, dom: await card.innerText() })
    if (day === 8) await snap('day8')
    await heard(button('朗读' + w, card), w)
  }
  if (await page.locator('.main-nav').getByRole('button', { name: '五十音', exact: true }).count()) {
    await page.locator('.main-nav').getByRole('button', { name: '五十音', exact: true }).click()
  } else {
    await page.locator('.main-nav').getByRole('button', { name: '更多', exact: true }).click()
    await page.locator('[aria-controls="tools-study"]').click()
    await page
      .locator('#tools-study')
      .getByRole('button', { name: /五十音/ })
      .click()
  }
  for (const [script, cat, glyph, word] of [
    ['片假名', '特殊拍', 'ッ', 'カップ'],
    ['平假名', '特殊拍', 'っ', 'きって'],
    ['片假名', '拗音', 'ヂュ', 'セカイヂュウ'],
    ['平假名', '拗音', 'ぢゅ', 'せかいぢゅう'],
  ]) {
    await button(script).click()
    await button(cat).click()
    await button(glyph).click()
    const focus = page.locator('.kana-context')
    await expect(focus.locator('b')).toContainText(word)
    result.kana.push({
      glyph,
      dom: await focus.innerText(),
      mouth: await page.locator('.kana-how').innerText(),
    })
    if (glyph === 'ッ') {
      expect(await focus.innerText()).not.toContain('きって')
      await snap('katakana')
      await heard(button('听发音'), 'カップ')
      await heard(focus.locator('button'), 'カップを洗う')
    }
  }
  expect(result.failures).toEqual([])
  console.log(
    'Search',
    result.queries.length,
    'lesson pitch',
    result.cards.length,
    'kana',
    result.kana.length,
    quiet ? 'simulated blob events' : 'blob playback',
    result.playback,
    'errors',
    result.failures,
  )
  writeFileSync(folder + '/browser.json', JSON.stringify(result, null, 2) + '\n')
} catch (error) {
  console.log(
    'visited',
    result.queries.map((q) => q.q),
    result.cards,
    result.kana.map((k) => k.glyph),
    result.failures,
  )
  console.log((await page.locator('body').innerText()).slice(-900))
  throw error
} finally {
  await browser.close()
}
