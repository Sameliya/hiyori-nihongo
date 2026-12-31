import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { freeze, produce } from 'immer'
import { fresh, logEvent, mistake, profileSchema, type Profile, type Sitting } from '../src/lib/profile'
import { createSerializer } from '../src/lib/serialize'
import { begin as beginRegional } from '../src/regional/engine'
import { readFileSync } from 'node:fs'
import { applyKnowledge } from '../src/knowledge/engine'
import { start as beginShift } from '../src/finale/engine'

const ledgers = ['cards', 'log', 'items', 'mistakes', 'awards'] as const
const card = 'err:quiz:1'
function sample(second = false): Profile {
  const p = fresh()
  const n = Number(second)
  const word = second ? '乙' : '甲'
  const at = Date.UTC(2026, 7, n + 1)
  p.created = at
  p.revision = n
  p.onboarding = second ? 'zero' : 'placed'
  p.placement = second ? 16 : 36
  p.legacyStations = [1 + n]
  p.starter = {
    0: { version: 1, rev: 1, seed: n, completed: [], turn: { at: 0, misses: [], wrong: [] } },
  }
  p.checkpoints = {
    1: {
      day: 1,
      revision: 1,
      updatedAt: at,
      active: {
        openedAt: at,
        round: 1,
        locked: [],
        pencil: n,
        plays: 0,
        heard: false,
        verified: false,
        script: false,
      },
      repaired: [],
    },
  }
  p.katakana = second
  p.name = '旅人' + word
  p.day = 1 + n
  p.kana = second ? 'い' : 'あ'
  p.steps[1] = [second ? '写作' : '新知']
  p.kanaLog[p.kana] = [word]
  p.drafts['引号"・𠮟'] = word + '\ud800\n\u0000\\𠮟\udfff'
  p.drafts['2'] = '二'
  p.drafts['1'] = '一'
  p.finale = { 7: beginShift(7, n) }
  p.sound = { mode: 'off', level: n, foley: false, touch: second, chosen: second }
  const day = second ? 20 : 15
  const file = second ? 'kobe' : 'naha'
  const mission = JSON.parse(readFileSync('content/regional/' + file + '.json', 'utf8'))
  p.regional = { [mission.day]: beginRegional(mission, p) }
  p.features = { 1: { start: at, rev: 1, position: n, answers: [n, -1, -1] } }
  p.domains = { version: 1, clue: { [day]: { marked: false, selected: n } } }
  p.changes = [{ id: crypto.randomUUID(), revision: n, at, changes: ['clue'] }]
  p.bonds = { version: 1, rin: { memories: [{ day: 3, side: second ? 1 : 0, firstAt: at }] } }
  applyKnowledge(p, { id: word, type: 'grammar', day, at, label: word, rating: 3, eventId: 'g' + n })
  const article = second ? 'science-01' : 'society-01'
  p.edition = {
    version: 1,
    last: article,
    entries: { [article]: { rev: 1, started: at, listens: 0, heard: 0, text: false, pencil: n } },
  }
  p.encounters = {
    repairs: { '3.0': { key: word, version: n + 1, tries: 0, found: false, hint: second } },
  }
  p.transfer = { 1: { shown: at, hint: second, first: { at, pick: n } } }
  p.today = {
    date: new Date(at).toISOString().slice(0, 10),
    startedAt: at,
    tasks: [{ kind: 'recall', day: 1, index: second ? 1 : 0, tries: 1 }],
  }
  mistake(
    p,
    {
      id: 'quiz:1',
      day: 1,
      skill: '词汇',
      prompt: word,
      given: '错',
      answer: '对',
      why: word,
      options: ['对', '错'],
      material: word,
    },
    at,
  )
  logEvent(p, 'practice', '词汇', true, 2 + n, 1, '练习', 1, at)
  for (let i = 0; i < 32; i++) {
    const id = 'note:' + i
    p.items[id] = {
      id,
      kind: '笔记',
      day: 1,
      front: word,
      back: word.repeat(42000),
      tags: [word],
      at,
      fav: second,
      audio: '',
    }
  }
  const seat: Sitting = {
    id: 'N1',
    timed: false,
    stage: 0,
    index: n,
    start: at,
    deadline: at + 6600000,
    break: false,
    seed: n,
    answers: Array(101).fill(1),
    seconds: Array(101).fill(n),
    played: [],
    flagged: [n],
  }
  p.attempts.N1 = seat
  p.scores.push({ id: seat.id, sitting: seat, score: 0, right: 0, passed: false, at })
  p.settings.editor = word
  p.vault = second ? { iv: 'AA==', cipher: 'AQ==' } : null
  p.furigana = second
  p.speed = 1 + n / 2
  p.keepAlive.push('2026-08-0' + (n + 1))
  p.conversations.test = [{ role: 'user', content: word }]
  return profileSchema.parse(p)
}

function compare(serialize: (p: Profile) => string, p: Profile, field?: string) {
  // A mismatch must not flood test logs with megabytes of serialized notes.
  assert.ok(serialize(p) === JSON.stringify(p), 'Unexpected JSON for ' + (field ?? 'profile'))
}

test('按存档原键序逐项替换顶层字段，缺省值、数字键、罕见字和转义均与原生 JSON 相同', () => {
  const serialize = createSerializer()
  const current = freeze(sample(), true)
  const alternate = freeze(sample(true), true)
  assert.deepEqual(Object.keys(current).sort(), Object.keys(profileSchema.shape).sort())
  compare(serialize, current)
  compare(serialize, current)
  for (const key of Object.keys(current) as (keyof Profile)[]) {
    if (key !== 'schema') assert.notDeepEqual(current[key], alternate[key], key)
    const changed = { ...current, [key]: alternate[key] }
    compare(serialize, changed, key)
    compare(serialize, current, key)
  }
  const reordered = Object.fromEntries(Object.entries(current).reverse()) as Profile
  compare(serialize, reordered)
  compare(serialize, { ...reordered, katakana: undefined })
  delete reordered.onboarding
  delete reordered.placement
  delete reordered.legacyStations
  delete reordered.starter
  delete reordered.checkpoints
  delete reordered.katakana
  delete reordered.finale
  delete reordered.encounters
  delete reordered.transfer
  delete reordered.today
  compare(serialize, reordered)
})

function watchWrites(t: TestContext) {
  const stringify = JSON.stringify
  const mock = t.mock.method(JSON, 'stringify')
  const serialize = createSerializer()
  return (state: Profile, write = serialize) => {
    mock.mock.resetCalls()
    assert.ok(write(state) === stringify(state))
    return mock.mock.calls.map((c) => c.arguments[0])
  }
}

test('同长度改写后仅复用未变的深冻结数据，缓存不跨存档、实例或小档重置', (t) => {
  const p = freeze(sample(), true)
  const calls = watchWrites(t)
  const small = fresh()
  assert.deepEqual(calls(small), [small])
  assert.deepEqual(calls(small), [small])
  assert.deepEqual(calls(p), [p])
  const cold = calls(p)
  const warm = calls({ ...p, revision: 2 })
  for (const key of ledgers) {
    assert.ok(cold.includes(p[key]), key)
    assert.ok(!warm.includes(p[key]), key)
  }
  const changed = produce(p, (draft) => {
    draft.cards[card].back = draft.cards[card].back.replace('甲', '乙')
    draft.items['note:0'].tags[0] = '乙'
    draft.awards.practice = 4
    draft.mistakes['quiz:1'].given = '乙'
    draft.log[0].xp = 4
  })
  assert.equal(JSON.stringify(changed).length, JSON.stringify(p).length)
  const replaced = calls(changed)
  const again = calls(p)
  for (const key of ledgers) {
    assert.ok(replaced.includes(changed[key]), key)
    assert.ok(again.includes(p[key]), key)
  }
  assert.deepEqual(calls(p, createSerializer()), [p])
  calls(small)
  assert.deepEqual(calls(p), [p])
})

test('长记录分两次核验卡片与日志，交错写入仅复用紧邻上一版的不可变字段', (t) => {
  const p = sample()
  p.log = Array.from({ length: 8192 }, (_, i) => ({ ...p.log[0], at: p.created + i }))
  freeze(p, true)
  const calls = watchWrites(t)
  const first = calls(p)
  const second = calls({ ...p, revision: 2 })
  const third = calls({ ...p, revision: 3 })
  assert.ok(first.includes(p.cards) && first.includes(p.log))
  assert.ok(!second.includes(p.cards) && second.includes(p.log))
  assert.ok(!third.includes(p.cards) && !third.includes(p.log))
  const appended = produce(p, (draft) => {
    draft.log.push({ ...draft.log[0], at: p.created + 8192 })
  })
  const update = calls(appended)
  assert.ok(!update.includes(p.cards) && update.includes(appended.log))
  assert.ok(calls(p).includes(p.log))
})

test('不缓存可变对象、浅冻结的嵌套对象或冻结的动态字段', () => {
  const serialize = createSerializer()
  const p = sample()
  let points = 4
  Object.defineProperty(p.awards, 'late', { enumerable: true, get: () => points })
  Object.freeze(p.awards)
  Object.freeze(p.log)
  Object.freeze(p.cards)
  Object.freeze(p.cards[card])
  Object.freeze(p.items)
  Object.freeze(p.items['note:0'])
  compare(serialize, p)
  compare(serialize, p)
  for (let i = 5; i < 8; i++) {
    points = i
    p.log[0].xp = i
    p.cards[card].memory.reps = i
    p.items['note:0'].tags[0] = String(i)
    p.mistakes['quiz:1'].count = i
    compare(serialize, p)
  }
})

test('数组按下标读取隐藏访问器，带自定义序列化方法的字段收到原始键名', () => {
  const p = sample()
  let label = '甲'
  Object.defineProperty(p.items['note:0'].tags, '0', {
    enumerable: false,
    get: () => label,
  })
  Object.freeze(p.items['note:0'].tags)
  freeze(p.items, true)
  const serialize = createSerializer()
  compare(serialize, p)
  compare(serialize, p)
  label = '乙'
  compare(serialize, p)
  Object.defineProperty(p.settings, 'toJSON', { value: (key: string) => key })
  compare(serialize, p)
  Object.defineProperty(p, 'toJSON', { value: (key: string) => ({ key, label }) })
  compare(serialize, p)
})
