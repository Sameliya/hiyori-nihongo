import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { fresh, profileSchema, type Profile } from '../src/lib/profile'
import { backup, restore } from '../src/lib/storage'
import { start, type Session } from '../src/adventure/session'
import { applyTransfer, transferPlan, week } from '../src/pilot/transfer'
import { transferSchema } from '../src/pilot/schema'
import { slips } from '../src/pilot/slips'
import { keepReply, replyCue } from '../src/pilot/reply'
import { firstMark } from '../src/cast/replies'
import { readFileSync } from 'node:fs'
import {
  excludeImported,
  areaOf,
  enroll,
  exportReport,
  localSchema,
  markTransfer,
  observe,
  reportSchema,
  since,
} from '../src/pilot/metrics'

const now = Date.UTC(2026, 0, 5, 0, 0),
  day = 86400000
const sample = (p = fresh()) => enroll(p, 'beginner', now, 'Asia/Tokyo', randomUUID())
function clear(p: Profile, d: number, at: number, change?: (v: Session) => void) {
  const s = start(123)
  const common = {
    plays: 0,
    misses: 0,
    solved: true,
    transcript: false,
    hint: false,
    first: 'private first',
    last: 'private last',
  }
  s.history = [
    { ...common, voices: [1, 1], plays: 1 },
    { ...common, last: d === 2 ? '林' : '听林的留言' },
    { ...common, plays: 1 },
    { ...common },
  ]
  s.firstRun = structuredClone(s.history)
  s.updated = at
  s.firstAt = at
  change?.(s)
  p.drafts['adventure:v1:' + d] = JSON.stringify(s)
}
test('说话练习在首答后自选，重看纸条不会重置复习间隔，也不把练习记成新题首答', () => {
  const p = fresh()
  const audio = JSON.parse(readFileSync('public/aivis-voice/course1/index.json', 'utf8'))
  for (const { day: d, key } of slips) {
    const at = now + week
    clear(p, d, now)
    assert(!keepReply(p, d, at, at))
    assert(applyTransfer(p, d, { type: 'open' }, at))
    assert(!keepReply(p, d, at, at))
    assert(applyTransfer(p, d, { type: 'submit', pick: (key + 1) % 4 }, at))
    const original = structuredClone(p.transfer![d])
    assert(!keepReply(p, d, at - 1, at))
    assert(keepReply(p, d, at, at))
    const cue = replyCue(d)
    assert(audio[cue.audio])
    assert(!cue.front.includes(cue.audio))
    const card = p.cards[cue.id]
    assert.equal(card.memory.reps, 0)
    card.memory.reps = 1
    assert(keepReply(p, d, at, at + day))
    assert.equal(p.cards[cue.id].memory.reps, 1)
    assert.deepEqual(p.transfer![d], original)
  }
  assert.equal(Object.keys(p.cards).length, 11)
  assert.deepEqual(p.steps, {})
  assert.equal(p.scores.length, 0)
})
test('站台独立完成需要听完两位旅客和留言，旧记录或重玩不能补记', () => {
  const p = fresh()
  clear(p, 1, now)
  const s: Session = JSON.parse(p.drafts['adventure:v1:1'])
  assert.equal(firstMark(p, 1, s), '独立完成')
  s.firstRun![2].plays = 0
  assert.equal(firstMark(p, 1, s), '走完剧情')
  s.firstRun![2].plays = 1
  delete s.firstRun![0].voices
  assert.equal(firstMark(p, 1, s), '走完剧情')
  s.firstRun![0].voices = [1, 2]
  assert.equal(firstMark(p, 1, s), '重听后完成')
  s.firstRun![0].transcript = true
  assert.equal(firstMark(p, 1, s), '借助原文或提示')
  s.firstRun![0].misses = 1
  assert.equal(firstMark(p, 1, s), '订正后完成')
  s.firstRun![0].misses = 2
  assert.equal(firstMark(p, 1, s), '核对过线索')
})
test('十一站各自等待满一百六十八小时，新题的提示与首答单独保留', async () => {
  const p = fresh()
  assert.equal(transferPlan(p, now).pending.length, 0)
  assert.equal(slips.length, 11)
  assert.equal(new Set(slips.map((s) => s.note)).size, 11)
  for (const [index, slip] of slips.entries()) {
    assert.equal(slip.day, index + 1)
    assert.equal(new Set(slip.choices).size, 4)
    assert(slip.choices[slip.key])
    assert(slip.why && slip.setting && slip.clue && !slip.note.includes(slip.why))
    const d = slip.day,
      finish = now + d * 1000,
      due = finish + week
    assert(!applyTransfer(p, d, { type: 'open' }, finish))
    clear(p, d, finish)
    assert.equal(transferPlan(p, due - 1).pending.length, 0)
    assert(!applyTransfer(p, d, { type: 'open' }, due - 1))
    assert.deepEqual(
      transferPlan(p, due).pending.map((r) => r.slip.day),
      [d],
    )
    assert(!applyTransfer(p, d, { type: 'submit', pick: 0 }, due))
    assert(applyTransfer(p, d, { type: 'open' }, due))
    if (d % 2) {
      assert(applyTransfer(p, d, { type: 'hint' }, due))
      assert(!applyTransfer(p, d, { type: 'hint' }, due))
    }
    for (const pick of [-1, 0.1, 4, NaN]) assert(!applyTransfer(p, d, { type: 'submit', pick }, due))
    const pick = (slip.key + 1) % 4
    assert(applyTransfer(p, d, { type: 'submit', pick }, due + 100))
    assert(!applyTransfer(p, d, { type: 'open' }, due + 200))
    assert(!applyTransfer(p, d, { type: 'submit', pick: slip.key }, due + 300))
    assert(!applyTransfer(p, d, { type: 'hint' }, due + 400))
    assert.deepEqual(p.transfer?.[d], { shown: due, hint: d % 2 === 1, first: { pick, at: due + 100 } })
    assert.equal(transferPlan(p, due + 400).done.length, d)
  }
  const next = await restore(await backup(p, ''), '')
  assert.deepEqual(next.transfer, p.transfer)
  assert.equal(next.scores.length, 0)
  assert.deepEqual(next.steps, {})
  assert.deepEqual(next.awards, {})
  assert.deepEqual(next.log, [])
  assert(profileSchema.safeParse(fresh()).success)
})
test('拒绝无效索引、篡改时间、额外文本和没有可信完成时间的旧记录', () => {
  const row = { shown: now, hint: false }
  assert(transferSchema.safeParse({ '11': row }).success)
  for (const v of [
    { 0: row },
    { '12': row },
    { '03': row },
    { 1: { ...row, first: { at: now - 1, pick: 0 } } },
    { 1: { ...row, first: { at: now, pick: 4 } } },
    { 1: { ...row, text: 'anything' } },
  ])
    assert(!transferSchema.safeParse(v).success)
  const p = fresh()
  clear(p, 1, now, (s) => {
    delete s.firstAt
    delete s.updated
  })
  assert(!applyTransfer(p, 1, { type: 'open' }, now + week))
  clear(p, 1, now)
  assert(applyTransfer(p, 1, { type: 'open' }, now + week))
  assert(!applyTransfer(p, 1, { type: 'submit', pick: 1 }, now))
  p.drafts['adventure:v1:1'] = '{'
  assert(!applyTransfer(p, 1, { type: 'hint' }, now + week + 1))
})
test('D1 以加入时区自然日为准，春秋夏令时日、跨年、跨日界线不按毫秒取整', () => {
  const p = fresh()
  for (const [a, b] of [
    ['2026-03-08T00:00:00-08:00', '2026-03-09T00:00:00-07:00'],
    ['2026-11-01T00:00:00-07:00', '2026-11-02T00:00:00-08:00'],
    ['2026-12-31T23:59:59-08:00', '2027-01-01T00:00:00-08:00'],
  ]) {
    const run = enroll(p, 'advanced', Date.parse(a), 'America/Los_Angeles', randomUUID())
    assert.equal(since(run, Date.parse(b) - 1), 0)
    assert.equal(since(run, Date.parse(b)), 1)
  }
  const run = enroll(p, 'other', Date.UTC(2026, 0, 1, 9, 59), 'Pacific/Kiritimati', randomUUID())
  assert.equal(since(run, Date.UTC(2026, 0, 1, 10)), 1)
})
test('只打开页面不计操作，重复切回不增天数，首站一次听完与借助原文分开', () => {
  for (const intervention of ['plain', 'transcript', 'miss', 'hint', 'notHeard']) {
    const p = fresh(),
      run = sample()
    observe(run, p, 'adventure/1', false, now)
    observe(run, p, 'adventure/1', false, now)
    assert.deepEqual(run.days, [{ day: 0, active: false, last: 'adventure', areas: ['adventure'] }])
    assert.equal(run.first.step, 1)
    clear(p, 1, now + 400, (s) => {
      if (intervention === 'hint') s.firstRun![3].hint = true
      if (intervention === 'miss') s.firstRun![2].misses = 1
      if (intervention === 'transcript') s.firstRun![0].transcript = true
      if (intervention === 'notHeard') s.firstRun![0].voices = [0, 1]
    })
    observe(run, p, 'adventure/1', true, now + 500)
    assert.equal(run.first.finished, true)
    assert.equal(run.first.independent, intervention === 'plain')
    assert.equal(run.first.heard, intervention !== 'notHeard')
    clear(p, 1, now + 600)
    observe(run, p, 'adventure/1', true, now + 700)
    assert.equal(run.first.independent, intervention === 'plain')
    observe(run, p, 'lesson/1/5', false, now + day)
    observe(run, p, 'postmap/22', false, now + day)
    assert(!run.days[1].active)
    assert.deepEqual(run.days[1].areas, ['lesson', 'map'])
    observe(run, p, 'today', true, now + day + 500)
    observe(run, p, 'journal', false, now + day + 600)
    assert.equal(run.days.length, 2)
    assert(run.days[1].active)
  }
})
test('首站资格排除先玩后加入，七天新题不补录旧答案，加入后辅助与独立首答分开', () => {
  const p = fresh()
  clear(p, 1, now - week * 2)
  applyTransfer(p, 1, { type: 'open' }, now - week)
  applyTransfer(p, 1, { type: 'submit', pick: 0 }, now - week)
  const run = sample(p)
  observe(run, p, 'adventure/1', true, now)
  assert(!run.first.fresh)
  assert(!markTransfer(run, '1', true, false, now + week))
  for (const d of [2, 3, 4]) {
    clear(p, d, now + 1000)
    observe(run, p, 'adventure/' + d, true, now + 1001)
  }
  assert(!markTransfer(run, '2', true, false, now + week + 999))
  assert(!markTransfer(run, '2', true, false, now + week + 3000, now + week - 1))
  assert(!markTransfer(run, '03', true, false, now + week + 3000))
  assert(markTransfer(run, '2', false, false, now + week + 1000))
  assert(!markTransfer(run, '2', true, false, now + week + 1001))
  assert(markTransfer(run, '3', true, true, now + week + 1001))
  const report = exportReport(run, now + 8 * day)
  assert.deepEqual(report.available, [2, 3, 4])
  assert.deepEqual(report.responses, {
    2: { correct: false, assisted: false },
    3: { correct: true, assisted: true },
  })
  assert(localSchema.safeParse(run).success)
})
test('匿名导出仅含固定代号和相对天数，封闭 30 天后冻结资格与操作', () => {
  const p = fresh()
  const run = sample()
  p.name = 'secret-name'
  p.drafts['note:1'] = 'secret-name'
  clear(p, 1, now + 1)
  observe(run, p, 'adventure/1', true, now + 1)
  observe(run, p, 'exam/secret-name', true, now + day)
  observe(run, p, 'secret-name/11', true, now + week)
  assert.equal(areaOf('secret-name/11'), null)
  assert.equal(areaOf('#starter/0'), 'kana')
  assert.equal(areaOf('check/1'), 'lesson')
  assert.equal(areaOf('check/61/tomorrow'), 'lesson')
  assert.equal(areaOf('check/86/week'), 'lesson')
  clear(p, 2, now + 25 * day)
  observe(run, p, 'adventure/2', true, now + 25 * day)
  const report = exportReport(run, now + 32 * day)
  const raw = JSON.stringify(report)
  assert(
    !/secret-name|Asia|Tokyo|2026|private|secret|joined|learnt|omit/.test(raw.replace(report.sample, '')),
  )
  assert.equal(report.closedDays, 30)
  assert.deepEqual(report.available, [1])
  assert(!markTransfer(run, '1', true, false, now + 32 * day))
  observe(run, p, 'today', true, now + 90 * day)
  assert.deepEqual(exportReport(run, now + 91 * day), report)
  assert(!reportSchema.safeParse({ ...report, extra: 'private' }).success)
  assert(
    !reportSchema.safeParse({
      ...report,
      days: [{ day: 0, active: true, last: 'other', areas: ['other'] }],
    }).success,
  )
})

test('恢复和拉取其他设备的首通不冒充本机内测学习或抬高 D0 完成', () => {
  const blank = fresh(),
    incoming = fresh()
  const pilot = sample(blank)
  clear(incoming, 1, now + 1200)
  clear(incoming, 2, now - 1)
  excludeImported(pilot, blank, incoming)
  observe(pilot, incoming, 'adventure/1', false, now + 3000)
  observe(pilot, incoming, 'adventure/2', false, now + 3200)
  assert.deepEqual(pilot.learnt, {})
  assert.deepEqual(pilot.omit, [1, 2])
  assert.equal(pilot.first.fresh, true)
  assert.equal(pilot.first.step, 0)
  assert.equal(pilot.first.finished, false)
  assert.equal(pilot.days[0].active, false)
  assert.equal(markTransfer(pilot, '1', true, false, now + week + 5000), false)
  clear(incoming, 3, now + 4000)
  observe(pilot, incoming, 'adventure/3', true, now + 4100)
  assert.equal(pilot.learnt[3], now + 4000)
  assert.ok(localSchema.safeParse(pilot).success)
})
