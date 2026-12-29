import { readRecord } from '../src/lib/domains'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { returnsFor, routeFor } from '../content/journey'
import { readSources } from '../scripts/parse'
import { assess, matches, memoryKey, readStamps } from '../src/adventure/memory'
import { echoAnswer, echoForms } from '../src/adventure/readings'
import { stops } from '../src/adventure/route'
import { taskFor } from '../src/adventure/scenes'
import { advance, sessionKey, start } from '../src/adventure/session'
import { fresh } from '../src/lib/profile'

test('两百道回访都能用假名填写或订正，片假名、半角、句末标点不影响结果', () => {
  for (let day = 1; day <= 100; day++) {
    for (const q of returnsFor(day)) {
      const forms = echoForms(q)
      const reading = forms.find((s) => /^[ぁ-ゖー]+$/u.test(s))
      assert.ok(reading, day + ' ' + q.line)
      const katakana = reading.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96))
      assert.equal(echoAnswer(q, '　' + katakana + '。 '), reading)
      for (const s of forms) {
        assert.ok(matches(q, s) && s.length <= 64, day + ' ' + s)
        assert.ok(!matches(q, s + 'よよ'), day + ' ' + s)
      }
      for (const distractor of q.distractors ?? []) {
        assert.ok(!matches(q, distractor + '。'), day + ' ' + distractor)
      }
    }
  }
  assert.equal(echoAnswer(returnsFor(2)[0], 'ｿﾚ。'), 'それ')
  assert.equal(echoAnswer(returnsFor(40)[0], 'ひっこしてきたばかりです'), 'ひっこしてきたばかりです')
})

test('回访只接纳与题意一致的写法，区分时刻、数量、同音字和规则来源', () => {
  const cases: [number, 0 | 1, string[], string[]][] = [
    [1, 0, ['もり'], ['盛り', 'ミカ', 'もりさん']],
    [
      6,
      1,
      ['四時三十分に', '４時３０分に', '4時半に', 'よじさんじゅっぷんに', 'よじさんじっぷんに'],
      ['四時三十分', '４時３．０分に', '四時半まで', 'しじはんに', '四時十三分に'],
    ],
    [
      7,
      0,
      ['おちゃひとつとみずふたつ', 'お茶ひとつと水二つ', 'お茶１つと水２つ'],
      ['お茶二つと水一つ', 'おちゃふたつとみずひとつ', 'お茶-1つと水2つ'],
    ],
    [19, 0, ['とったり'], ['取ったり', 'とつたり', 'とって']],
    [29, 0, ['あけられます'], ['開けれます', 'あけます', '閉められます']],
    [41, 0, ['さいちゅうに'], ['のさいちゅうに', 'もなかに']],
    [
      49,
      1,
      ['ことになっております', 'こととなっています', '事となっております'],
      ['ことにしています', 'ことにしました', 'ことになる', 'ことになっている', 'ことになりません'],
    ],
    [63, 0, ['あきしだい'], ['すきしだい', 'あくしだい']],
    [86, 1, ['そくして'], ['則して', 'そっして']],
    [97, 0, ['をきんじえない'], ['をきんじない', 'を禁じざるを得ない']],
  ]
  for (const [day, index, good, bad] of cases) {
    const q = returnsFor(day)[index]
    for (const s of good) assert.ok(matches(q, s), day + ' ' + s)
    for (const s of bad) assert.ok(!matches(q, s), day + ' ' + s)
  }
})

test('第 2 站首答只认原选项，订正可用「ソレ。」且不改变首答、记录数与重试次数', () => {
  const course = { ...readSources().courses[1], ...routeFor(2) }
  const stop = stops[1]
  let s = start(42)
  for (let step = 0; step < stop.steps; step++) {
    const task = taskFor(stop, course, s)!
    if (task.lines) s = advance(stop, s, task, { type: 'showText' })
    s = advance(stop, s, task, { type: 'answer', value: task.choices.find(task.accepts)! })
    s = advance(stop, s, task, { type: 'next' })
  }
  const p = fresh()
  const key = memoryKey(2)
  p.drafts[sessionKey(stop)] = JSON.stringify(s)
  assert.equal(assess(p, course, undefined, 0, { kind: 'respond', text: 'ソレ。' }), false)
  assert.equal(assess(p, course, undefined, 0, { kind: 'respond', text: 'あれ' }), true)
  const raw = readRecord(p, key)
  const [before] = readStamps(raw)
  assert.equal(assess(p, course, raw, 0, { kind: 'fix', text: 'コレ。' }), false)
  assert.equal(assess(p, course, raw, 0, { kind: 'fix', text: 'ソレ。' }), true)
  assert.equal(assess(p, course, raw, 0, { kind: 'fix', text: 'ソレ。' }), false)
  assert.deepEqual(readStamps(readRecord(p, key)), [{ ...before, corrected: true }])
  assert.equal(p.log.length, 1)
})
