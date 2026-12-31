import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { readSources } from '../scripts/parse'
import { bossDays, bossPaper, spokenOptions, useLibrary } from '../src/lib/course'
import { shuffle } from '../src/lib/exam'
import {
  diagnostics,
  due,
  errors,
  fix,
  fresh,
  logEvent,
  mistake,
  nextCard,
  profileSchema,
  questionKey,
  reviewCard,
  type Profile,
} from '../src/lib/profile'
import { newSitting, questionError, updateExam } from '../src/lib/seats'
import { listenScript } from '../src/ui/Question'
import { takeKey } from '../src/lib/speechKeys'
import { listeningPaper } from '../src/ui/ReviewListening'

const lib = readSources()
useLibrary(lib)
const first = (p: Profile) => diagnostics(p).filter((d) => d.total)
const when = Date.UTC(2026, 3, 5, 12)

test('同卷自由练习全错，随后两次限时全对也不改变首次交卷诊断', () => {
  const p = fresh()
  for (let run = 0; run < 3; run++) {
    const start = when + run * 86400000
    const a = newSitting('N1', run > 0, start)
    a.answers.fill(run ? 0 : 1)
    if (!run) a.answers[0] = -1
    p.attempts.N1 = a
    updateExam(p, 'N1', start + 1000)
    if (a.timed) {
      a.break = false
      a.played = Array.from({ length: 30 }, (_, i) => 71 + i)
      updateExam(p, 'N1', start + 2000)
    }
  }
  const saved = profileSchema.parse(JSON.parse(JSON.stringify(p)))
  const before = structuredClone(saved)
  assert.deepEqual(
    saved.scores.map((s) => s.score),
    [180, 180, 0],
  )
  assert.equal(errors(saved).length, 0)
  assert.deepEqual(
    first(saved).map((d) => [d.skill, d.total, d.right, d.repeated]),
    [
      ['听力', 30, 0, 60],
      ['阅读', 26, 0, 52],
      ['词汇', 25, 0, 50],
      ['语法', 20, 0, 40],
    ],
  )
  assert.deepEqual(saved, before)
})

test('旧版精读、小测、周测复用 98 道题，订正与切换入口均不增加首答样本', () => {
  const p = fresh()
  const shared = bossDays.flatMap((day) =>
    bossPaper(day, lib.courses)
      .filter((q) => q.id.startsWith('d'))
      .map((q) => [day, q] as const),
  )
  assert.equal(shared.length, 98)
  for (const [day, q] of shared) {
    const exam = 'exam:boss' + day + ':' + q.id
    assert.equal(questionKey('retry:' + exam), q.id)
    logEvent(p, 'daily:' + q.id, q.bank, false)
    logEvent(p, exam, q.bank, true, 2, day, '考试')
    logEvent(p, 'retry:' + q.id, q.bank, true)
    if (q.bank === '阅读') logEvent(p, q.id, q.bank, true)
  }
  assert.deepEqual(
    first(p).map((d) => [d.skill, d.total, d.right, d.repeated]),
    [
      ['听力', 28, 0, 56],
      ['阅读', 40, 0, 126],
      ['语法', 28, 0, 56],
    ],
  )
})

test('老档只有订正、温习或自评时，保留次数，不补造首答成绩', () => {
  const p = fresh()
  logEvent(p, 'retry:exam:N1:N1-1', '词汇', true)
  logEvent(p, 'exam:N1:N1-1', '词汇', true, 2, 100, '考试')
  logEvent(p, 'review:err:exam:N1:N1-1:2026-03-07', '词汇', true, 3, 100, '温习')
  logEvent(p, 'shadow:100', '口语', true)
  assert.deepEqual(first(p), [])
  assert.equal(diagnostics(p).find((d) => d.skill === '词汇')?.self, 1)
})

test('订正只排一次短间隔复查，复查时才可记作独立回忆', () => {
  const p = fresh()
  const q = lib.papers.N1[87]
  const problem = questionError(q, 1, 'exam:N1:' + q.id, 100)
  mistake(p, problem, when)
  const card = p.cards['err:' + problem.id]
  const correctedAt = when + 5_000
  const again = nextCard(card, 1, correctedAt)
  fix(p, problem.id, correctedAt)
  fix(p, problem.id, correctedAt + 10_000)
  assert.equal(errors(p).length, 0)
  assert.equal(p.mistakes[problem.id].solved, true)
  assert.deepEqual(card.memory, again)
  assert.equal(card.memory.reps, 1)
  assert.equal(Date.parse(card.memory.due), correctedAt + 60_000)
  assert.deepEqual(due(p, correctedAt), [])
  assert.deepEqual(due(p, correctedAt + 60_000), [card])
  assert.equal(p.log.length, 1)
  assert.equal(p.log[0].good, false)
  assert.equal(p.log[0].xp, 0)
  assert.deepEqual(first(p), [])
  reviewCard(p, card.id, 3, 5, correctedAt + 65_000)
  assert.equal(p.log.filter((e) => e.kind === '温习' && e.good).length, 1)
  const reps = card.memory.reps
  mistake(p, problem, correctedAt + 86400000)
  fix(p, problem.id, correctedAt + 86400000 + 5_000)
  assert.equal(card.memory.reps, reps + 1)
  assert.equal(Date.parse(card.memory.due), correctedAt + 86400000 + 65_000)
})

test('五卷听力错题均能按原题型重播，口述选项与打乱后的顺序一致，离线音频齐全', () => {
  const sounds = new Set(
    readdirSync('src/data')
      .filter((f) => f.startsWith('voice-'))
      .flatMap((f) => Object.keys(JSON.parse(readFileSync('src/data/' + f, 'utf8')))),
  )
  const voices = new Map<string, string>()
  for (const volume of readdirSync('public/aivis-voice', { withFileTypes: true }).filter((f) =>
    f.isDirectory(),
  )) {
    const root = 'public/aivis-voice/' + volume.name + '/'
    const index = JSON.parse(readFileSync(root + 'index.json', 'utf8'))
    const clips = JSON.parse(readFileSync(root + 'manifest.json', 'utf8')).clips
    for (const key of Object.keys(index)) voices.set(key, clips[key].parts[0].voice)
  }
  let hidden = 0
  for (const [level, qs] of Object.entries(lib.papers)) {
    for (const q of qs.filter((q) => q.bank === '听力')) {
      const p = fresh()
      const id = 'exam:' + level + ':' + q.id
      mistake(p, questionError(q, 1, id, 100))
      assert.equal(listeningPaper(p.mistakes[id]), level)
      const order = shuffle(q.answers.length, 31)
      const lines = listenScript(q, order)
      const expected = q.material.split('\n')
      if (q.type !== '即时应答') expected.push(q.prompt)
      if (spokenOptions(q)) {
        if (level === 'N1') hidden++
        expected.push(...order.map((i) => q.answers[i]))
      }
      const count = q.material.split('\n').length
      assert.deepEqual(
        lines,
        expected.map((text, i) => (q.id === 'N5-67' && i >= count ? takeKey(text, 1, 'mao') : text)),
      )
      for (const [i, line] of lines.entries()) {
        assert.ok(sounds.has(expected[i]), q.id)
        const voice = voices.get(line) ?? (line !== expected[i] ? voices.get(expected[i]) : undefined)
        assert.ok(voice, q.id)
        if (q.id === 'N5-67' && i >= count) assert.equal(voice, 'mao')
      }
    }
  }
  assert.equal(hidden, 16)
})
