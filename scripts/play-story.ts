import { readRecord } from '../src/lib/domains'
import { quietMedia } from './quiet-media.mjs'
// Run against a production build: npm run test:story [-- --width=320 --save-state=mobile.json]
// The only navigation from outside the app is the initial visit and a reload.
// The compact phone takes the other route and opens the next letter preview.
// All progress comes from touch input in a fresh, isolated mobile context.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { chromium, type Page } from '@playwright/test'
import { trips } from '../content/journey/index'
import {
  complete as finishRegion,
  mission as findRegion,
  saved as loadProgress,
} from '../tests/regional-actions'
import { memory as branchFor } from '../src/regional/engine'
import { fileSlip } from '../tests/encounter-helper'
import type { Beat } from '../content/journey/types'
import type { Profile } from '../src/lib/profile'
import type { Session } from '../src/adventure/session'
import { readSources } from './parse'
import { snapshotLine, umbrellaCaption } from '../src/story/snapshots'
import { chapterFor, chapters } from '../src/story/chapters'
import type { Chapter } from '../src/story/types'
import { planFor } from '../content/station'
import { stationLabel, chapterLabel, stationPlace, taskLabel } from '../src/station/terminology'

const { values } = parseArgs({
  options: {
    width: { type: 'string', default: '390' },
    opening: { type: 'boolean', default: false },
    flow: { type: 'boolean', default: false },
    'save-state': { type: 'string' },
  },
})
const width = Number(values.width)
assert(width === 320 || width === 390, 'Use --width=320 or --width=390')
const alternate = width === 320
const viewport = { width, height: alternate ? 568 : 844 }
const port = Number(process.env.HIYORI_PORT ?? 5196)
assert(Number.isInteger(port) && port > 0 && port <= 65535, 'Invalid HIYORI_PORT')
const baseURL = 'http://127.0.0.1:' + port
const sources = readSources().courses
const lines = sources.map(snapshotLine)
const regular = new Map(trips.map((t) => [t.day, t]))
const byEnd = new Map(chapters.map((c) => [c.end, c]))
const start = performance.now()
const button = (page: Page, scope: string, name: string | RegExp) =>
  page.locator(scope).getByRole('button', { name, exact: typeof name === 'string' })
const tap = (page: Page, scope: string, name: string | RegExp) => button(page, scope, name).tap()
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true }).waitFor()
// Node has no browser catalog, so unrenamed tasks come from the source itinerary.
const onward = (day: number) => {
  const label = taskLabel(day)
  return label === '开始委托' ? regular.get(day)!.action : label
}

async function submit(page: Page, b: Beat) {
  if (b.mode === 'dial') {
    for (const [i, v] of b.answer.entries()) {
      const row = page.locator('.dial-row').nth(i)
      assert.equal(await row.locator('strong').textContent(), b.dials[i][0])
      await row.getByRole('button', { name: b.dials[i][v + 1], exact: true }).tap()
    }
  } else if (b.mode === 'pick' || b.mode === 'quote') {
    return tap(page, '.decisions', b.items[b.answer[0]])
  } else {
    for (const i of b.answer) await tap(page, '.piece-bank', b.items[i])
  }
  await page.locator('.board-submit').tap()
}

// These four stations have their own controls. Resolve randomized roles,
// quantities and seats from the prompt and signs on screen, never the seed.
async function special(page: Page, day: number, step: number) {
  const choose = (name: string | RegExp) => tap(page, '.decisions', name)
  if (step === 3 && day !== 2) {
    const parts =
      day === 1
        ? ['私は', '留学生', 'です。']
        : day === 7
          ? ['おにぎりを', '二つ', 'ください。']
          : ['一起下单', '前后分坐']
    for (const value of parts) await tap(page, '.fill-slip', value)
    return page.locator('.fill-slip .primary').tap()
  }
  switch (day) {
    case 1: {
      if (step === 1) return choose(alternate ? '听田中的留言' : '听林的留言')
      if (step === 2) return choose(alternate ? '日语老师' : '留学生')
      const target = await page.locator('.scene-step h2').innerText()
      const lines = await page.locator('.scene-script p').allTextContents()
      assert.equal(lines.length, 2)
      const seat = lines.find((line) => line.includes('リンさん') === target.includes('田中'))
      assert(seat)
      return choose(seat.includes('靠窗') ? '交给靠窗的旅客' : '交给靠走道的旅客')
    }
    case 2: {
      if (step === 0) {
        const words = await page.locator('.scene-script').innerText()
        assert.match(words, /白|黒/)
        const umbrella = words.includes('白') ? '白伞' : '黑伞'
        lines[1] = umbrellaCaption(sources[1], umbrella)
        return tap(page, '.umbrella-rack', umbrella)
      }
      if (step === 1) return choose(alternate ? '林自己拿' : '请店员代拿')
      const speaker = await page.locator('.guest.talking').innerText()
      return choose(speaker.includes('空手') ? 'それ' : 'これ')
    }
    case 7: {
      const order = step
        ? await page.locator('.order-slip p').first().innerText()
        : 'ラーメン 一つ　餃子一皿'
      const two = order.includes('二つ')
      if (step === 1) {
        const call = await page.locator('.order-slip p').last().innerText()
        return choose(
          call.includes('二つ') === two ? 'はい。' : two ? 'いいえ、二つです。' : 'いいえ、一つです。',
        )
      }
      await tap(page, '.meal-tray', '加一碗面')
      if (two) await tap(page, '.meal-tray', '加一碗面')
      if (order.includes('一皿')) await tap(page, '.meal-tray', '加一盘')
      return tap(page, '.meal-tray', '端上桌')
    }
    case 91: {
      if (step === 0) {
        await tap(page, '.theater-tabs', '剧评乙')
        await page.locator('.theater-line').filter({ hasText: '気付いただろうか' }).waitFor()
        return choose('改成疑问，文中没有定论')
      }
      const request = await page.locator('blockquote.order-slip').innerText()
      assert.match(request, /ポケット|ほかの客/)
      const front = request.includes('ポケット')
      return choose(step === 1 ? (front ? '最前列' : '最後列') : front ? /握り潰して/ : /視野に収まる/)
    }
    default:
      throw Error('Missing playable station ' + day)
  }
}

async function station(page: Page, day: number) {
  const t = regular.get(day)
  const at = t?.fork.at
  const path = (day + Number(alternate)) % 2
  await page.waitForURL((url) => url.hash === '#adventure/' + day)
  await heading(page, planFor(day).topic)
  assert((await page.locator('.scene-sheet > .row').first().innerText()).includes(chapterLabel(day)))
  for (let i = 0; i < 4; i++) {
    const prompt = page.locator('.scene-step h2')
    await prompt.waitFor()
    const transcript = button(page, '.scene-step', '看日文')
    if (await transcript.isVisible()) {
      await transcript.tap()
      await page.locator('.scene-script p').first().waitFor()
    }
    if (day === 9 && i === 0) {
      await fileSlip(page, alternate ? 'リンさんへ　田中より' : '留学生')
    }
    if (!t || at === undefined) await special(page, day, i)
    else if (i === at) {
      assert.equal(await prompt.textContent(), t.fork.prompt)
      await tap(page, '.decisions', t.fork.paths[path])
    } else {
      const scene = i > at ? i - 1 : i
      const b = scene === at && path === 1 ? t.fork.other : t.scenes[scene]
      assert.equal(await prompt.textContent(), b.prompt)
      await submit(page, b)
    }
    await page.locator('.scene-outcome .feedback.good').waitFor()
    await tap(page, '.scene-outcome', i === 3 ? '完成委托' : '继续')
    await page.locator('.scene-outcome .feedback.good').waitFor({ state: 'detached' })
  }
  await heading(page, '委托完成')
  if (t) {
    assert.equal(await page.locator('.ticket-stub p').textContent(), t.ending)
    assert.equal(
      await page.locator('.ticket-stub small').textContent(),
      stationLabel(day) + ' ' + t.fork.paths[path],
    )
  }
}

// Take the two new chapter assignments within a single uninterrupted story.
// The narrow phone also checks that older saves can go straight to the letter.
async function closingShift(page: Page, day: 7 | 11) {
  await page.locator(values.flow ? '.station-next .journal-handoff' : '.route-onward .finale-link').tap()
  await page.waitForURL((url) => url.hash === '#finale/' + day)
  const read = async () => {
    await tap(page, '.finale', '看日文')
    await tap(page, '.finale', day === 7 ? '回到摊前' : '回到柜台')
    await page.locator('.final-desk').waitFor()
  }
  const put = (text: string) =>
    page
      .locator('.final-stock')
      .getByRole('button', { name: new RegExp('^' + text + '，') })
      .tap()
  const submit = () => page.locator('.final-submit').tap()
  const forward = async () => {
    await submit()
    await tap(page, '.final-receipt', day === 7 ? '接下一桌' : '办下一件')
    await read()
  }
  if (day === 11) {
    const dinner = await page.evaluate(() => {
      const record = JSON.parse(localStorage.getItem('hiyori.v1')!) as Profile
      return record.finale?.['7']?.receipts[0].final[0]
    })
    assert(dinner && dinner.length === 1)
    const recalled = await page.locator('.final-memory').innerText()
    assert(recalled.includes(dinner[0] === 0 ? '一碗面' : '一盘饺子'))
  }
  await read()
  if (day === 7) {
    const sent = await page.locator('.final-already b').innerText()
    await put(sent === '一碗拉面' ? '饺子' : '拉面')
    await forward()
    if ((await page.locator('.final-prices b').innerText()).includes('2,000')) await put('500 円')
    await put('100 円')
    await put('100 円')
    await forward()
    for (const [target, meal] of [
      ['妈妈', ['拉面', '热茶']],
      ['一起吃', ['饺子']],
      ['说话人', ['饭团两只', '热茶']],
    ] as const) {
      await page.locator('.final-target').filter({ hasText: target }).tap()
      for (const food of meal) await put(food)
    }
  } else {
    for (const item of ['信', '明信片', '邮票']) await put(item)
    await forward()
    for (const item of ['下雨', '画框里', '山里']) await put(item)
    await forward()
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('hiyori.v1')!) as Profile)
    const walk = (JSON.parse(readRecord(saved, 'adventure:v1:9')!) as Session).firstRun?.[2]?.last
    const lead = walk === '替林圈条小路' ? 60 : 30
    assert.equal(saved.finale?.['11']?.walk, lead === 60 ? 'trail' : 'direct')
    assert((await page.locator('.final-lead b').innerText()).includes(String(lead)))
    for (const [label, time] of [
      ['明天喝茶', 6],
      ['周六看夜景', 12],
    ] as const) {
      for (let n = 0; n < time - lead / 30; n++) await tap(page, '.final-clock', label + '推迟半小时')
    }
  }
  await submit()
  await page.locator('.final-count').waitFor()
  assert.match(await page.locator('.final-count').innerText(), /首听答对 0\/3/)
  assert.equal(await page.locator('.final-tickets article').count(), 3)
  console.log('Passed chapter assignment', day, 'three assisted receipts')
  await tap(page, '.final-receipt', '翻开本章来信')
}

async function send(page: Page, c: Chapter) {
  const last = c.end === 100
  if ((values.flow || values.opening || !alternate) && (c.end === 7 || c.end === 11))
    await closingShift(page, c.end)
  else if (c.end > 11) {
    const task = findRegion(c.id)
    const branch = branchFor(task, await loadProgress(page))
    assert.notEqual(branch, undefined, 'No branch memory in ' + c.id)
    await page
      .locator(values.flow ? '.station-next .journal-handoff' : '.route-onward .region-link')
      .tap()
    await page.locator('.region-heading h1').waitFor()
    await finishRegion(page, task, branch!)
    const receipt = (await loadProgress(page)).regional![c.end]
    assert.equal(receipt.branch, branch)
    assert.equal(receipt.slips.length, 3)
    assert.equal(receipt.original, undefined)
    assert.equal(receipt.remembered, true)
    assert.ok(receipt.slips.every((row) => row.reads && row.heard === 0 && !row.misses))
    await tap(page, '.region-result', last ? '去教室门口迎新' : '翻开本章来信')
  } else await tap(page, '.route-onward', last ? '去教室门口迎新' : '翻开本章来信')
  await page.waitForURL((url) => url.hash === '#letters/' + c.end)
  if (last) {
    await heading(page, '他指着地图，停住了')
    await heading(page, '换你来接待')
    assert.match(await page.locator('.letter-fold article').innerText(), /东京，教室门口/)
    await tap(page, '.post-choices', '帰りの、何でしょう？')
    await page.locator('.post-original').filter({ hasText: '母に電話' }).waitFor()
    if (alternate) {
      await tap(page, '.post-choices', '带他去车站，查回程班次')
      await page.locator('.post-warn').filter({ hasText: '他没有问班次' }).waitFor()
      assert.equal(await page.locator('.reply-choices').count(), 0)
    }
    await tap(page, '.post-choices', '回去前，陪他找能给母亲打电话的地方')
  }
  await heading(page, c.title)
  const chapter = page.locator('.letter-fold article')
  assert.equal(await chapter.locator('.letter-meta span').first().textContent(), chapterLabel(c.start))
  assert.equal(await chapter.locator('.post-local').textContent(), '当地小记' + c.culture)
  assert.equal(await original(page, '.post-original .japanese'), c.letter)
  assert.equal(await page.locator('.post-footer > p').textContent(), c.beats.at(-1))
  // An earlier choice can be just under the sticky bag after tapping a lower
  // one. Centre the button before tapping, then require the saved selection.
  for (const n of c.task.answer) {
    const choice = button(page, '.reply-choices', c.task.choices[n])
    const exposed = await choice.evaluate((el) => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
      const { left, top, width, height } = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(left + width / 2, top + height / 2))
    })
    assert(exposed, 'Blocked reply choice on day ' + c.end + ': ' + c.task.choices[n])
    await choice.tap()
    await choice.and(page.locator('[aria-pressed=true]:enabled')).waitFor()
  }
  await tap(page, '.envelope', '寄出回信')
  await button(page, '.post-gift', '已收下' + c.item).waitFor()
  assert.deepEqual(await page.locator('.post-receipt > p').allTextContents(), [c.task.why, c.reply])
  assert.equal(await page.locator('.post-receipt > small').textContent(), '首次答对')
  const stamp = button(page, '.letter-next', '已盖到访章')
  await stamp.waitFor()
  const ending = button(page, '.post-receipt', '翻开手帐封底')
  if (last) {
    await button(page, '.post-receipt', '给林写一封信').waitFor()
    await ending.tap()
    await page.waitForURL((url) => url.hash === '#keepsakes/100')
    return
  }
  assert.equal(await ending.count(), 0)
  const next = chapterFor(c.end + 1)
  assert.equal(next.start, c.end + 1)
  const onward = button(page, '.post-receipt', '下一章 ' + stationPlace(next.start))
  await onward.waitFor()
  if (alternate) {
    await tap(page, '.letter-next', '先看下一封信')
    await page.waitForURL((url) => url.hash === '#letters/' + next.start)
    await heading(page, next.title)
    if (next.end === 100) {
      await heading(page, '尚未寄出的信')
      assert.equal(await page.locator('.post-original, .reply-choices').count(), 0)
    } else {
      assert.equal(await original(page, '.post-original .japanese'), next.letter)
      assert.equal(await page.locator('.post-footer > p').textContent(), next.beats[0])
    }
    await tap(page, '.post-nav', stationLabel(next.start) + ' 手帐')
  } else await onward.tap()
  await page.waitForURL((url) => url.hash === '#journal/' + next.start)
}
// Compare the Japanese text without the optional ruby pronunciations.
async function original(page: Page, selector: string) {
  return page.locator(selector).evaluate((el) => {
    const copy = el.cloneNode(true) as HTMLElement
    for (const ruby of copy.querySelectorAll('rt')) ruby.remove()
    return copy.textContent
  })
}

async function album(page: Page) {
  await heading(page, '旅途纪念')
  await page.getByText('已收下 17/17 件，走过 100 站', { exact: true }).waitFor()
  await page.getByText('到访章 17/17', { exact: true }).waitFor()
  assert.deepEqual(
    await page.locator('.album-spot.stamped strong').allTextContents(),
    chapters.map((c) => c.item),
  )
  assert.equal(await page.locator('.arrival').count(), 17)
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.object-frame img').length === 17 &&
      [...document.querySelectorAll<HTMLImageElement>('.object-frame img')].every(
        (el) => el.complete && el.naturalWidth,
      ),
  )
  await heading(page, '给下一位旅行者')
  assert.match(await page.locator('.last-leaf p').innerText(), /林把这本手帐放回博多的早餐桌/)
  assert.equal(await page.locator('.last-leaf blockquote').innerText(), '说完第一句，记得等一等。')
  await button(page, '.last-leaf', '查看 N1 备考记录').waitFor()
  assert.equal(await page.locator('.pin-collection').count(), 1)
  assert.match(await page.locator('.pin-collection').innerText(), /周测纪念章（0\/14 枚）/)
}
async function photos(page: Page) {
  await tap(page, '.objects-book', '沿途相册（100 张）')
  await heading(page, '沿途相册')
  await page.getByText('已收下 100/100 张', { exact: true }).waitFor()
  assert.equal(await page.locator('.photo-wheel option').count(), 100)
  assert(await button(page, '.photo-wheel', '下一张照片').isDisabled())
  const images = new Set<string>()
  for (let day = 100; day >= 1; day--) {
    await page.waitForFunction(
      (n) => {
        const image = document.querySelector<HTMLImageElement>('.photo-image img')
        return (
          document.querySelector('.photo-image span')?.textContent === n &&
          image?.complete &&
          image.naturalWidth > 0
        )
      },
      String(day).padStart(2, '0'),
    )
    // Each photo has a different decoded image, even when the resource is a new blob URL.
    images.add(
      await page.locator('.photo-image img').evaluate(async (image: HTMLImageElement) => {
        await image.decode()
        const tile = document.createElement('canvas')
        tile.width = tile.height = 16
        tile.getContext('2d')!.drawImage(image, 0, 0, 16, 16)
        return tile.toDataURL()
      }),
    )
    assert.equal(images.size, 101 - day, 'Repeated photo on day ' + day)
    assert.equal(await page.locator('.photo-print header strong').textContent(), stationPlace(day))
    const line = lines[day - 1]
    assert.equal(await page.locator('.photo-caption .photo-cue').textContent(), line.cue)
    await tap(page, '.photo-caption', '翻看那句话')
    assert.equal(await original(page, '.photo-quote .japanese'), line.jp)
    assert.equal(await page.locator('.photo-quote p').textContent(), line.zh)
    if (day > 1) await tap(page, '.photo-wheel', '上一张照片')
  }
  assert(await button(page, '.photo-wheel', '上一张照片').isDisabled())
  await tap(page, '.photo-book', '旅途纪念')
  await album(page)
}
async function audit(page: Page) {
  return page.evaluate((flow) => {
    const { steps, scores, attempts, drafts, domains, checkpoints, log } = JSON.parse(
      localStorage.getItem('hiyori.v1')!,
    ) as Profile
    const stations = Object.keys(domains!.adventure!)
      .map((k) => {
        const { firstRun, firstAt, cleared } = domains!.adventure![k]
        const day = Number(k)
        if (
          cleared !== day ||
          !firstAt ||
          firstRun?.length !== 4 ||
          !firstRun.every((a) => a.solved && !a.misses)
        )
          throw new Error('Incomplete ' + k)
        return day
      })
      .sort((a, b) => a - b)
    const sent = Object.entries(domains!.letters!)
      .filter(([, v]) => v.sent)
      .map(([k]) => 'letters:v1:' + k)
      .sort()
    if (log.some((e) => (!flow && e.kind !== '过关') || !e.good))
      throw Error('Unexpected study log entry')
    const records = Object.values(checkpoints ?? {})
    if (
      records.length !== (flow ? stations.length : 0) ||
      records.some(
        (r) =>
          !r.passedAt ||
          !r.first?.hits.every(Boolean) ||
          !r.first.script ||
          r.first.verified ||
          r.tomorrow ||
          r.week,
      )
    )
      throw Error('Unexpected station, hearing or transfer evidence')
    if (flow && log.some((e) => e.skill === '听力' && e.kind !== '过关'))
      throw Error('Assisted text counted as independent listening')
    return {
      stations,
      sent,
      phone: drafts['letters:handoff:note'],
      steps,
      scores,
      attempts,
      events: log.map((e) => e.id),
    }
  }, values.flow)
}

async function badges(page: Page) {
  await tap(page, '.main-nav', '更多')
  await page.locator('[aria-controls="tools-notebook"]').tap()
  await tap(page, '.tool-list', /御朱印与成就/)
  await heading(page, '加练纪念 0/100')
  await tap(page, 'dialog .segments', '成就')
  for (const title of ['首枚御朱印', '全套御朱印', 'N1 首卷达标']) {
    const medal = page.locator('.medal').filter({ has: page.getByText(title, { exact: true }) })
    await medal.waitFor()
    assert.equal(await medal.evaluate((el) => el.classList.contains('won')), false, title)
  }
  await tap(page, 'dialog', '关闭')
  await tap(page, 'dialog[aria-label="更多"]', '关闭')
}

const learned = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, ['新知']]))
async function mainTest(page: Page, day: number) {
  const plan = planFor(day)
  await page.locator('.scene-check .btn.primary').tap()
  await page.waitForURL((url) => url.hash === '#check/' + day)
  const indices = new Set<number>()
  for (let i = 0; i < 3; i++) {
    const item = page.locator('.cp-question')
    await item
      .locator('.cp-position')
      .filter({ hasText: '第 ' + (i + 1) + '/3 题' })
      .waitFor()
    const index = Number(await item.getAttribute('data-question'))
    assert(!indices.has(index) && plan.check[index])
    indices.add(index)
    const q = plan.check[index]
    assert.equal(await page.locator('.cp-transcript,.cp-answers,.cp-review').count(), 0)
    if (i === 2) {
      assert.equal(index, 2)
      await tap(page, '.checkpoint', '用文字作答')
      await page.locator('.cp-transcript').waitFor()
    }
    const correct = page
      .locator('.cp-options button')
      .filter({ has: page.getByText(q.options[q.key].replace(' · ', '，'), { exact: true }) })
    await correct.tap()
    await correct.and(page.locator('[aria-pressed=true]')).waitFor()
    await page.locator('.cp-submit').tap()
  }
  await page.locator('.cp-finish .station-next').waitFor()
  assert.match(await page.locator('.cp-finish').innerText(), /首次答对 3\/3 题/)
}
async function check(page: Page) {
  const initial = await page.goto('/', { waitUntil: 'domcontentloaded' })
  assert.equal(initial?.status(), 200)
  await page.locator('.start-known').waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('hiyori.v1')), null)
  await page.getByText('通关 0/100 站', { exact: true }).waitFor()
  await page.locator('.start-known').tap()
  await page.locator('.lesson-heading').waitFor()
  await tap(page, '.lesson-directions', '回到手帐')
  for (let day = 1; day <= (values.opening ? 11 : 100); day++) {
    const journal = values.flow || day === 1 || byEnd.has(day - 1)
    if (journal) {
      const chapter = chapterFor(day)
      await button(page, '.journal-story', chapterLabel(day)).waitFor()
      const lead = await page.locator('.journal-lead').innerText()
      if (day === 1) assert.match(lead, /小晴捡到一张车票。先听听两位旅客怎么介绍自己。/)
      else if (day !== 100) assert.equal(lead, chapter.beats[day - chapter.start])
      assert((await page.locator('.journal-place').innerText()).includes(stationPlace(day)))
    }
    if (values.flow) {
      await page.locator('.station-flow[data-current=learn] .journal-lesson').tap()
      await page.locator('.lesson-heading .station-steps[data-station="' + day + '"]').waitFor()
      await heading(page, planFor(day).topic)
      await page.locator('.learn-continue').tap()
    } else if (journal) await page.locator('.journal-start').tap()
    else await tap(page, '.route-onward', '下一站 ' + onward(day))
    await station(page, day)
    if (day % 7 === 0) {
      const reminder = page.locator('.week-reminder')
      assert.equal(await reminder.count(), 1)
      assert.match(await reminder.innerText(), /查看周测/)
    }
    if (values.flow) await mainTest(page, day)
    const c = byEnd.get(day)
    if (c) await send(page, c)
    else if (values.flow) await page.locator('.station-next .journal-onward').tap()
    if (c || day % 10 === 0)
      console.log('Passed day', day, c?.item ?? '', Math.round((performance.now() - start) / 1000) + 's')
  }
  if (values.opening) {
    await page.reload()
    await page.locator('.journal-start').waitFor()
    const state = await audit(page)
    assert.deepEqual(
      state.stations,
      Array.from({ length: 11 }, (_, i) => i + 1),
    )
    assert.deepEqual(state.sent, ['letters:v1:hakata', 'letters:v1:unzen'])
    assert.equal(state.events.length, values.flow ? 57 : 13)
    assert.deepEqual(state.scores, [])
    assert.deepEqual(state.steps, values.flow ? learned(11) : {})
    const shifts = await page.evaluate(
      () => (JSON.parse(localStorage.getItem('hiyori.v1')!) as Profile).finale,
    )
    for (const d of ['7', '11'] as const) {
      const receipts = shifts?.[d]?.receipts
      assert(receipts?.length === 3 && receipts.every((r) => r.text && r.heard === 0 && r.misses === 0))
    }
    return
  }
  await album(page)
  const expected = {
    stations: Array.from({ length: 100 }, (_, i) => i + 1),
    sent: chapters.map((c) => 'letters:v1:' + c.id).sort(),
    events: chapters.flatMap((c) => [
      ...Array.from({ length: c.end - c.start + 1 }, (_, i) => c.start + i).flatMap((n) =>
        values.flow
          ? [
              'core:' + n,
              'adventure:' + n,
              'station:' + n + ':check:0',
              'station:' + n + ':check:1',
              'station:clear:' + n,
            ]
          : ['adventure:' + n],
      ),
      'letter:' + c.id,
    ]),
    phone: 'phone',
    steps: values.flow ? learned(100) : {},
    scores: [],
    attempts: {},
  }
  assert.deepEqual(await audit(page), expected)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await album(page)
  assert.deepEqual(await audit(page), expected)
  await photos(page)
  await tap(page, '.last-leaf', '查看 N1 备考记录')
  await heading(page, 'N1 备考记录')
  await heading(page, '整卷（0/3 套）')
  await heading(page, '短卷（0/6 套）')
  await page.getByText(/暂无完整的首次限时记录。/).waitFor()
  const records = page.locator('.study-paper').getByText('未做', { exact: true })
  assert.equal(await records.count(), 3)
  await tap(page, '.study-log', '回到手帐')
  await page.locator('.travel-progress .course-count[data-count="0"]').waitFor({ state: 'attached' })
  await page.getByText('通关 ' + (values.flow ? 100 : 0) + '/100 站', { exact: true }).waitFor()
  await page.getByText('掌握印 0', { exact: true }).waitFor()
  // Every listening prompt was opened with 看日文. None was a dictation.
  await page.locator('.journal-place').tap()
  await page.waitForURL((url) => url.hash === '#map/100')
  await page.locator('.map-chapter').waitFor()
  assert.equal(await page.getByLabel('百站进度').getAttribute('value'), values.flow ? '100' : '0')
  assert.equal(await page.locator('.journey-notes .course-count').getAttribute('data-count'), '0')
  await page.locator('.site-header .brand').tap()
  await tap(page, '.journal-action', '翻看整本手帐')
  await album(page)
  await badges(page)
  assert.deepEqual(await audit(page), expected)
}

// Reuse a running instance only if it serves this exact build. Only stop our own child.
async function startServer() {
  const release = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8').match(
    /version="(hiyori-[0-9a-f]{16})"/,
  )?.[1]
  assert(release, 'Build dist before running play-story')
  console.log(release, baseURL, viewport)
  const probe = () => fetch(baseURL, { method: 'HEAD', signal: AbortSignal.timeout(2000) })
  const existing = await probe().catch(() => null)
  function verify(response: Response) {
    assert.equal(
      response.headers.get('X-Hiyori-Entry'),
      '/open.html?v=' + release,
      'Unexpected server or build at ' + baseURL,
    )
  }
  if (existing) {
    verify(existing)
    return
  }
  const child = spawn(process.execPath, [fileURLToPath(new URL('./serve.mjs', import.meta.url))], {
    env: { ...process.env, HIYORI_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const stop = () => {
    if (child.exitCode === null && child.signalCode === null) child.kill()
  }
  process.once('exit', stop)
  try {
    await Promise.race([
      once(child.stdout, 'data', { signal: AbortSignal.timeout(4000) }),
      once(child, 'exit').then(() => {
        throw Error('Server exited before opening ' + baseURL)
      }),
    ])
    verify(await probe())
    return child
  } catch (e) {
    stop()
    throw e
  }
}
const child = await startServer()
try {
  const browser = await chromium.launch({ args: ['--mute-audio', '--disable-audio-output'] })
  try {
    const ctx = await browser.newContext({
      baseURL,
      viewport,
      isMobile: true,
      hasTouch: true,
      locale: 'zh-CN',
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    })
    await quietMedia(ctx)
    const page = await ctx.newPage()
    page.setDefaultTimeout(7000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
    })
    try {
      await check(page)
      assert.deepEqual(errors, [])
      const file = values['save-state']
      if (file) writeFileSync(file, JSON.stringify(await ctx.storageState()), { flag: 'wx', mode: 0o600 })
      console.log(
        values.opening
          ? 'Passed first 11 stations, two three-round finales, two letters and a cold reload'
          : 'Passed 100 stations, 17 letters, handoff, 17 stamps & keepsakes, 100 photos, reload and N1 readiness',
      )
    } catch (error) {
      console.error({
        location: page.url(),
        errors,
        screen: (
          await page
            .locator('main')
            .innerText({ timeout: 1000 })
            .catch(() => '')
        ).slice(-580),
      })
      throw error
    }
  } finally {
    await browser.close()
  }
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    const closed = once(child, 'exit')
    child.kill()
    await closed
  }
}
