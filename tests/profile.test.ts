import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addCourse,
  fresh,
  logEvent,
  streak,
  offsetDate,
  wordCue,
  enqueue,
  reviewCard,
  profileSchema,
  plan,
  mistake,
  fix,
  dayDone,
  finishStep,
  stepNames,
  completed,
  currentXp,
  due,
  nextCard,
} from '../src/lib/profile'
import { readSources } from '../scripts/parse'
import { assessInk } from '../src/lib/ink'
import { useLibrary } from '../src/lib/course'
import { createProfileStore, saveKey } from '../src/lib/storage'

const lib = readSources()
useLibrary(lib)
test('等待写锁时存档损坏，确认操作不能用旧快照覆盖原文，仍可显式恢复', async (t) => {
  const data = new Map([[saveKey, JSON.stringify(fresh())]])
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  }
  const locks = { request: (_key: string, run: () => boolean) => Promise.resolve().then(run) }
  for (const [key, value] of Object.entries({
    window: new EventTarget(),
    localStorage: storage,
    navigator: { locks },
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else Reflect.deleteProperty(globalThis, key)
    })
    Object.defineProperty(globalThis, key, { configurable: true, value })
  }
  const store = createProfileStore()
  const change = t.mock.fn((s: ReturnType<typeof fresh>) => {
    s.day = 2
  })
  const saving = store.confirm(change)
  const broken = '{"schema":1,"revision":'
  storage.setItem(saveKey, broken)
  assert.equal(await saving, false)
  assert.equal(change.mock.callCount(), 0)
  assert.equal(store.locked(), true)
  assert.equal(storage.getItem(saveKey), broken)
  assert.equal(await store.replace({ ...fresh(), day: 7 }), true)
  assert.equal(store.locked(), false)
  assert.equal(JSON.parse(storage.getItem(saveKey)!).day, 7)
})
test('全部 100 个关卡可结算，每日重复进入不重复获奖，FSRS 卡可序列化', () => {
  const p = fresh()
  for (const d of lib.courses) {
    assert.ok(!dayDone(p, d.day))
    for (const step of stepNames) finishStep(p, d, step)
    assert.ok(dayDone(p, d.day))
    for (const step of stepNames) finishStep(p, d, step)
    assert.equal(p.steps[d.day].length, stepNames.length)
  }
  assert.equal(completed(p).length, 100)
  assert.equal(currentXp(p), 6000)
  const roundtrip = profileSchema.parse(JSON.parse(JSON.stringify(p)))
  assert.equal(Object.keys(roundtrip.cards).length, lib.courses.flatMap((c) => c.words).length + 200)
})
test('FSRS 忘记、困难、记住和轻松间隔递增，重复收藏保留状态，到期排序', () => {
  const state = fresh()
  const cue = wordCue(lib.courses[0].words[0], 1)
  const start = +new Date('2026-09-07T12:00Z')
  enqueue(state, cue, start)
  const card = state.cards[cue.id]
  const times = ([1, 2, 3, 4] as const).map((g) => Date.parse(nextCard(card, g, start).due))
  assert.deepEqual(
    [...times].sort((a, b) => a - b),
    times,
  )
  assert.equal(new Set(times).size, 4)
  reviewCard(state, cue.id, 3, 4, start)
  assert.equal(card.memory.reps, 1)
  enqueue(state, cue, start + 1)
  assert.equal(state.cards[cue.id].memory.due, new Date(times[2]).toISOString())
  assert.equal(due(state, start).length, 0)
  assert.equal(due(state, times[2]).length, 1)
  const saved = profileSchema.parse(JSON.parse(JSON.stringify(state)))
  reviewCard(saved, cue.id, 3, 12, times[2])
  assert.ok(saved.cards[cue.id].memory.stability > 0)
  assert.ok(saved.cards[cue.id].memory.scheduled_days > 0)
})
test('正确、反向、起点偏移、过短、重复乱画的轨迹相互区分', () => {
  const path = Array.from({ length: 33 }, (_, i) => ({ x: i * 2, y: 18 + Math.sin(i / 5) * 7 }))
  assert.equal(assessInk(path, path), '')
  assert.match(assessInk([...path].reverse(), path), /方向/)
  assert.match(
    assessInk(
      path.map((p) => ({ ...p, y: p.y + 40 })),
      path,
    ),
    /起笔/,
  )
  assert.ok(assessInk(path.slice(0, 7), path))
  assert.ok(assessInk([...path, ...[...path].reverse(), ...path], path))
  assert.ok(assessInk([], path))
})
test('连胜使用本地日期，休息券保护空档且不虚增练习天数', () => {
  const p = fresh(),
    today = +new Date(2026, 10, 5, 12)
  for (const n of [-3, -2, 0]) logEvent(p, 'evt' + n, '口语', true, 5, 1, '练习', 2, today + 86400000 * n)
  assert.equal(streak(p, today).chain, 1)
  assert.equal(streak(p, today).gap, true)
  p.keepAlive.push(offsetDate(-1, today))
  assert.equal(streak(p, today).chain, 3)
  assert.equal(streak(p, today).attended.size, 3)
  assert.equal(streak(p, today).canSave, 1)
})
test('错因、用时与成功率影响薄弱项，订正保留计数并更新排期', () => {
  const p = fresh()
  for (let i = 0; i < 6; i++) {
    const at = Date.now() + i * 2000
    logEvent(p, 'song-' + i, '口语', true, 2, 1, '练习', 25, at)
    logEvent(p, 'word-' + i, '词汇', false, 0, 2, '练习', 43, at)
    mistake(
      p,
      {
        id: 'q2',
        skill: '词汇',
        day: 2,
        answer: 'そちら',
        why: '距听话人近',
        given: 'あちら',
        prompt: '方向',
      },
      at,
    )
  }
  assert.equal(plan(p).weak.skill, '词汇')
  assert.equal(plan(p).load, 5)
  assert.equal(p.mistakes.q2.count, 6)
  assert.equal(Object.keys(p.cards).length, 1)
  fix(p, 'q2')
  assert.ok(p.mistakes.q2.solved)
  assert.equal(p.cards['err:q2'].memory.reps, 1)
})
test('百张汉字卡必须有独立语境、实际读音与对应的离线范读', async () => {
  const p = fresh()
  for (const d of lib.courses) addCourse(p, d)
  const cue = Object.values(p.cards).filter((c) => c.kind === '汉字')
  const { readdirSync, readFileSync } = await import('node:fs')
  const sounds = new Set(
    readdirSync('src/data')
      .filter((f) => f.startsWith('voice-'))
      .flatMap((f) => Object.keys(JSON.parse(readFileSync('src/data/' + f, 'utf8')))),
  )
  assert.equal(new Set(cue.map((c) => c.front)).size, 100)
  for (const c of cue) {
    assert.equal(c.front.includes('undefined'), false, c.front)
    assert.ok(c.audio.split('・')[0].includes(lib.courses[c.day - 1].kanji[0]), c.front)
    assert.ok(sounds.has(c.audio), c.audio)
  }
})
