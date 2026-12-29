// Text-only: compare the actor plan with authoring files and existing paper
// metadata. These checks cannot initiate a synthesis job or media playback.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseExam } from '../scripts/parse'
import { reservePaper } from '../scripts/reserve'
import { examLines, examSchedule } from '../scripts/vertex-exams'
import { fullPapers, recordingKeys } from '../src/lib/editions'
import { shuffle } from '../src/lib/exam'
import type { Tape } from '../scripts/vertex-plan'
import type timeline from '../src/data/n1-timeline.json'

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
const all = examLines(),
  byKey = new Map(all.map((t) => [t.key, t])),
  schedules = examSchedule()
const tape = (key: string): Tape => {
  const clip = byKey.get(key)
  assert(clip, 'Missing ' + key)
  return clip
}
const original = (key: string) =>
  tape(key)
    .parts.map((part) => part.text)
    .join('')
const speech = (key: string) =>
  tape(key)
    .parts.map((part) => part.spoken ?? part.text)
    .join('')
const voice = (key: string) => tape(key).parts[0].role
const paper = (id: (typeof fullPapers)[number]) => (id === 'N1' ? parseExam('N1') : reservePaper(id))
const numeric = [
  'いち',
  'に',
  'さん',
  'よん',
  'ご',
  'ろく',
  'なな',
  'はち',
  'きゅう',
  'じゅう',
  'じゅういち',
]
const types = ['任务理解', '要点理解', '概要理解', '即时应答', '综合理解']
const leaders = [72, 77, 83, 88, 99]

test('三套整卷保留全部现有发话、选项、试音和报号键，按完整句切割长篇', () => {
  const books = [
    'src/data/voice-cue.json',
    'src/data/voice-examN1.json',
    'public/reserve-voice/N1B/index.json',
    'public/reserve-voice/N1C/index.json',
  ]
  const keys = new Set(books.flatMap((f) => Object.keys(read(f))))
  assert.equal(keys.size, 654)
  const narration = all.filter((t) => t.key.startsWith('n1-reserve-cue:'))
  assert.equal(narration.length, 10)
  for (const { key } of narration) keys.add(key)
  assert.deepEqual(new Set(byKey.keys()), keys)
  assert.equal(byKey.size, all.length)
  assert.equal(all.filter((c) => c.parts.length > 1).length, 17)
  const voices = new Set<string>()
  for (const t of all) {
    assert.equal(t.group, 'exam')
    assert.equal(t.day, 100)
    assert.equal(t.parts.length === 1, original(t.key).length <= 150)
    for (const [n, p] of t.parts.entries()) {
      assert.equal(p.role, voice(t.key))
      voices.add(p.role)
      assert(p.text.trim() && (p.spoken ?? p.text).trim())
      assert(p.text.length <= 150 && (p.spoken ?? p.text).length <= 150, t.key)
      if (n + 1 === t.parts.length) assert.equal(p.pause, 0)
      else {
        assert.match(p.text, /[。！？]$/u)
        assert(p.pause >= 180 && p.pause <= 260)
      }
    }
  }
  assert.deepEqual(
    voices,
    new Set(['rin', 'tanaka', 'chiyo', 'young', 'guide', 'clerk', 'elder', 'reporter']),
  )
})

test('逐题复听与新配音文本一致，主角和临时回应者不会混用，三个备选答句由同一人朗读', () => {
  for (const id of fullPapers) {
    const qs = paper(id).slice(71)
    for (const q of qs) {
      const rows = q.material.split('\n')
      const keys = recordingKeys(q)
      const reply = q.type === '即时应答',
        summary = q.type === '概要理解'
      assert.deepEqual(
        keys.map(original),
        [...rows, ...(reply ? [] : [q.prompt]), ...(reply || summary ? q.answers : [])],
        q.id,
      )
      let speakers = keys.slice(0, rows.length).map(voice)
      assert(!speakers.includes('reporter'))
      if (q.id === 'N1-100' || q.id === 'N1-101') {
        assert.equal(new Set(speakers).size, 3)
        speakers = speakers.slice(1)
        assert.equal(speakers[0], 'clerk')
        assert.equal(speakers[1], 'guide')
      }
      if (reply) {
        const responses = keys.slice(1).map(voice)
        assert.equal(responses.length, 3)
        assert.equal(new Set(responses).size, 1)
        assert.notEqual(responses[0], speakers[0])
        assert.notEqual(responses[0], 'reporter')
      } else {
        assert(keys.slice(rows.length).every((k) => voice(k) === 'reporter'))
        if (!summary) assert.notEqual(speakers[0], speakers[1])
        assert(
          speakers.every((v, i) => v === speakers[i % 2]),
          q.id,
        )
      }
    }
    const keys = qs.slice(-2).map((q) => recordingKeys(q))
    assert.equal(qs[28].material, qs[29].material)
    assert.notEqual(qs[28].prompt, qs[29].prompt)
    const compare = keys.map((list) => list.slice(0, -1).map((k) => tape(k).parts))
    assert.deepEqual(compare[0], compare[1])
  }
})

test('三卷时轴逐项核对旧版题位、洗牌、共享材料、预读和作答窗口，报号后只能接该位置的选项', () => {
  const used = new Set<string>()
  for (const id of fullPapers) {
    const prior: typeof timeline = read(
      id === 'N1' ? 'src/data/n1-timeline.json' : 'public/reserve-voice/' + id + '/timeline.json',
    )
    const schedule = schedules[id]
    assert.equal(schedule.items.length, 30)
    assert.equal(schedule.orderSeed, prior.orderSeed)
    assert.equal(schedule.check, prior.check)
    assert.equal(voice(schedule.check), 'reporter')
    assert.equal(voice(schedule.closing.audio), 'reporter')
    assert.match(original(schedule.closing.audio), /聴解.*終わり/)
    used.add(schedule.check)
    used.add(schedule.closing.audio)
    const qs = paper(id)
    let fixedMs = 0,
      units = 0
    for (const [position, item] of schedule.items.entries()) {
      const n = position + 72
      const q = qs[n - 1],
        key = q.id,
        reply = q.type === '即时应答'
      assert.equal(item.number, n)
      assert.equal(item.type, q.type)
      assert.equal(item.type, types[leaders.findLastIndex((start) => n >= start)])
      assert.deepEqual(item.order, prior.items[position].order, key)
      assert.deepEqual(item.order, shuffle(q.answers.length, prior.orderSeed + n - 1), key)
      const phases = item.parts
      const keys = recordingKeys(q, item.order)
      const material = q.material.split('\n').length
      const readings = phases.flatMap((p) => ('reading' in p ? [p.reading] : []))
      const expectedPreview = n <= 76 ? [12] : n <= 82 ? [19] : n === 99 || n === 100 ? [21] : []
      assert.deepEqual(readings, expectedPreview, key)
      const answer = reply ? 10 : n >= 99 ? 40 : n >= 83 ? 32 : 24
      assert.deepEqual(phases.at(-1), { response: answer })
      assert.equal(phases.filter((p) => 'response' in p).length, 1)
      for (const phase of phases) {
        if ('audio' in phase) used.add(phase.audio)
        if ('fixed' in phase) fixedMs += phase.fixed * 1000
        if ('reading' in phase) units += phase.reading
        if ('response' in phase) units += phase.response
      }
      const prompts = phases.filter((p) => 'audio' in p && p.audio === keys[material])
      if (!reply) assert.equal(prompts.length, n <= 82 ? 2 : 1)
      const speechKeys = phases.flatMap((p) => ('audio' in p && keys.includes(p.audio) ? [p.audio] : []))
      assert.deepEqual(
        speechKeys,
        [...(n <= 82 ? [keys[material]] : []), ...(n === 101 ? keys.slice(material) : keys)],
        key,
      )
      if (readings.length) {
        const start = phases.findIndex((p) => 'reading' in p)
        assert.deepEqual(phases[start + 1], { audio: keys[0] })
        if (n <= 82) assert.deepEqual(phases[start - 1], { audio: keys[material] })
      }
      if (n >= 83 && n <= 98) {
        const choices = keys.slice(-q.answers.length)
        for (const [slot, chosen] of choices.entries()) {
          const offset = phases.findIndex((p) => 'audio' in p && p.audio === chosen)
          assert.deepEqual(
            phases.slice(offset - 3, offset),
            [{ fixed: slot ? 1.3 : 0.9 }, { audio: numeric[slot] + '。' }, { fixed: 0.35 }],
            key,
          )
          assert.equal(original(chosen), q.answers[item.order[slot]])
        }
      }
      const cues = phases.flatMap((p) => ('audio' in p && !keys.includes(p.audio) ? [p.audio] : []))
      assert(cues.every((k) => voice(k) === 'reporter'))
      const cueText = cues.map(original)
      const group = leaders.findLastIndex((x) => n >= x)
      if (leaders.includes(n)) assert(cueText.some((t) => t.startsWith('問題' + numeric[group] + '。')))
      if (n < 100) assert(cueText.includes(numeric[n - leaders[group]] + 'ばん。'), key)
      if (n === 100) assert(cueText.some((t) => t.includes('質問が二つ')))
      if (n === 101) assert.equal(cues.length, 1)
    }
    assert.equal(units, 870)
    assert.equal(fixedMs, id === 'N1B' ? 237210 : 226410)
  }
  const unvoiced = all.filter((t) => !used.has(t.key)).map((t) => t.key)
  assert.deepEqual(unvoiced, [
    ...Array.from({ length: 17 }, (_, i) => 'N1B-101:line:' + i),
    ...Array.from({ length: 15 }, (_, i) => 'N1C-101:line:' + i),
  ])
})

test('角色与读音复核，保留姉弟、店长、教授、钟表店和同场共用题的上下文', () => {
  const [a, b, c] = fullPapers.map((id) => paper(id))
  const actor = (q: (typeof a)[number], line: number) => voice(recordingKeys(q)[line])
  assert.equal(actor(a[71], 1), 'tanaka')
  assert.equal(actor(b[75], 9), 'chiyo')
  assert.equal(actor(b[77], 5), 'tanaka')
  assert.equal(actor(b[99], 1), 'elder')
  assert.equal(actor(c[71], 1), 'chiyo')
  assert.equal(actor(c[78], 1), 'chiyo')
  for (const q of c.slice(-2)) {
    assert.equal(actor(q, 6), 'rin')
    assert.equal(actor(q, 9), 'guide')
  }
  assert.match(speech('N1B-74:line:0'), /にまく/)
  assert.match(speech('N1B-84:line:0'), /ごふん/)
  assert.match(speech('N1B-99:line:9'), /ゆきき/)
  assert.match(speech('N1C-86:line:0'), /イチギョー/)
  assert.match(speech('N1C-101:line:5'), /いちば/)
  assert.match(speech('N1C-100:line:13'), /手があく/)
  const aRead = read('content/voice-examN1.json')
  for (const [key, entry] of Object.entries(aRead))
    assert.equal(speech(key), (entry as { text: string }).text)
})
