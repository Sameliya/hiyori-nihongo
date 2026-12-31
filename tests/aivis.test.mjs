import { toHiragana } from 'wanakana'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { inventory, summary, digest, voices } from '../scripts/aivis/plan.mjs'
import { verifyVolume } from '../scripts/aivis/library.mjs'
import { speechLibrary } from '../server/speech-library.mjs'
import { takeKey } from '../src/lib/speechKeys.ts'
import { errands } from '../src/data/errands.ts'
import { recordingKeys, fullPapers } from '../src/lib/editions.ts'
import { reservePaper } from '../scripts/reserve.ts'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const library = read('public/library.json')
const plan = inventory()
const { entries, aliases } = plan
const models = new Set(library.courses.flatMap((d) => [d.grammar.example, d.speak[1], d.listen[0].jp]))
const choice = (text, rate, voice) => {
  const key = takeKey(text, rate, voice)
  return entries.get(aliases.get(key) ?? key)
}

test('旧包所有语音、三卷报题与第二季来稿均有分句，清单不把别名计作新录音', () => {
  const info = summary(plan)
  assert.equal(info.original, 13031)
  assert.equal(info.core, 3590)
  assert.equal(info.volumes.exam.clips, 664)
  assert.equal(info.volumes.edition.clips, 40)
  assert.equal(info.volumes.journey.clips, 17 + 34 + 28 + 36)
  assert.equal(info.clips, info.original + 10 + 40 + 1 + info.volumes.shadow.clips)
  assert.equal(info.jobs, 15360)
  for (const key of plan.sources.keys()) assert(entries.has(key))
  assert.equal([...entries.keys()].filter((k) => k.startsWith('n1-reserve-cue:')).length, 10)
  for (const [key, target] of aliases) assert(!entries.has(key) && entries.has(target))
  for (const row of entries.values())
    for (const p of row.parts) {
      assert.match(p.id, /^[a-f0-9]{64}$/)
      assert(voices.includes(p.voice) && [1, 0.8].includes(p.speed))
      assert((p.spoken ?? p.text).length > 0 && (p.spoken ?? p.text).length <= 4096)
      assert(!/[a-z0-9:]/i.test(p.spoken ?? p.text))
    }
})

test('100 站的线上和离线范读使用同一音色、语速、地址与校音稿', () => {
  for (const item of speechLibrary().values()) {
    const p = choice(item.key, 1).parts[0]
    assert.equal(p.id, item.id)
    assert.equal(p.voice, item.voice)
    assert.equal(p.text, item.text)
    assert.equal(p.spoken ?? p.text, item.spoken ?? item.text)
  }
  for (const d of library.courses) {
    const sequence = d.listen.map((t) => choice(t.jp, 1).parts[0].voice)
    assert.equal(new Set(sequence).size, 2)
    sequence.forEach((v, i) => assert.equal(v, sequence[i % 2]))
    for (const text of [d.grammar.example, d.speak[1], ...d.listen.map((t) => t.jp)]) {
      const slow = choice(text, 0.8).parts[0]
      assert.deepEqual(slow, { ...choice(text, 1).parts[0], speed: 0.8 })
    }
  }
  assert.equal(models.size, 299)
  const all = [...models, ...errands.map((e) => e.reply)]
  assert.equal(all.length, 304)
  for (const text of all) {
    const normal = choice(text, 1).parts[0]
    for (const voice of voices)
      for (const speed of [1, 0.8]) {
        const tape = choice(text, speed, voice)
        assert.deepEqual(tape.parts, [{ ...normal, voice, speed }])
        assert.equal(tape.parts[0].id, digest(text))
      }
  }
})

test('5,439 个词头按该词自己的读音合成，保留助词和校音用字', () => {
  const asRead = new Map(
    Object.entries({
      朝: 'あさ',
      犬: 'いぬ',
      傘: 'かさ',
      オ: 'を',
      ワ: 'は',
      エ: 'へ',
      'スペイン語。': 'すぺいんご',
    }),
  )
  let count = 0
  for (const [key, tape] of entries) {
    const pair = key.match(/^(?:onyomi:)?([^\n]+)・([ぁ-ゖー]+)$/u)
    if (!pair) continue
    count++
    const part = tape.parts[0]
    const spoken = part.spoken ?? part.text
    assert.equal(tape.parts.length, 1)
    assert(
      toHiragana(spoken) === pair[2] ||
        toHiragana(spoken, { convertLongVowelMark: false }) === pair[2] ||
        asRead.get(spoken) === pair[2],
      part.id,
    )
  }
  assert.equal(count, 5439)
})

test('整卷与短卷按题分配音色，报题、对话与应答可区分，最后两问共用一份会话', () => {
  assert.equal(entries.get('いちばん。').parts[0].spoken, 'イチバン。')
  for (const id of fullPapers) {
    const paper = id === 'N1' ? library.papers.N1 : reservePaper(id)
    for (const q of paper.filter((q) => q.bank === '听力')) {
      const keys = recordingKeys(q)
      const count = q.material.split('\n').length
      const actors = keys.map((k) => entries.get(k).parts[0].voice)
      const start = Number(id === 'N1' && /^N1-10[01]$/.test(q.id))
      for (let i = start; i < count; i++) {
        assert.notEqual(actors[i], 'nise')
        if (i > start) assert.notEqual(actors[i], actors[i - 1])
      }
      if (q.type === '即时应答') {
        assert.equal(new Set(actors.slice(count)).size, 1)
        assert.notEqual(actors[0], actors[count])
      } else assert(actors.slice(count).every((v) => v === 'nise'))
    }
    const shared = (q) =>
      recordingKeys(q)
        .slice(0, q.material.split('\n').length)
        .map((k) => entries.get(k).parts.map(({ id, ...p }) => p))
    assert.deepEqual(shared(paper[99]), shared(paper[100]))
  }
  for (const t of [...entries.values()].filter((t) => t.kind === 'trial')) {
    assert(t.parts.every((p) => (p.voice === 'nise') === (p.role === 'reporter')))
    const cast = new Map(t.parts.map((p) => [p.role, p.voice]))
    assert.equal(new Set(cast.values()).size, cast.size)
  }
})

test('N5 到 N2 听解逐题检查，复用课内对白时各选项的应答人仍一致', () => {
  let total = 0
  for (const level of ['N5', 'N4', 'N3', 'N2']) {
    for (const q of library.papers[level].filter((q) => q.bank === '听力')) {
      total++
      const actors = recordingKeys(q).map((k) => entries.get(aliases.get(k) ?? k).parts[0].voice)
      const count = q.material.split('\n').length
      for (let i = 1; i < count; i++) assert.notEqual(actors[i - 1], actors[i], q.id)
      if (q.type === '即时应答') {
        assert.equal(new Set(actors.slice(count)).size, 1, q.id)
        assert.notEqual(actors[0], actors[count], q.id)
      } else
        assert(
          actors.slice(count).every((v) => v === 'nise'),
          q.id,
        )
    }
  }
  assert.equal(total, 112)
  const question = library.papers.N5.find((q) => q.id === 'N5-67')
  const order = [2, 0, 1]
  const lines = recordingKeys(question, order)
    .slice(1)
    .map((k) => entries.get(aliases.get(k) ?? k).parts[0])
  assert.deepEqual(
    lines.map((p) => p.text),
    order.map((i) => question.answers[i]),
  )
  assert(lines.every((p) => p.voice === 'mao'))
  assert(lines.some((p) => p.spoken?.startsWith('あにの')))
  assert(lines.every((p) => !speechLibrary().has(p.id)))
  const minutes = [...entries.values()].filter(
    (t) => t.volume === 'levels' && /人に十分ほど|駅から十分ぐらい/.test(t.key),
  )
  assert.equal(minutes.length, 2)
  assert(minutes.every((t) => t.parts[0].spoken.includes('じゅっぷん')))
})

test('发布时拒绝旧脚本、错声线、错语速、损坏片段与不连续索引', () => {
  const root = 'public/aivis-voice/course1/'
  const group = [...entries.values()].filter((t) => t.volume === 'course1')
  const meta = read(root + 'manifest.json')
  const index = read(root + 'index.json')
  const data = readFileSync(root + 'data.pack')
  assert.equal(verifyVolume(group, meta, index, data).size, group.length)
  const key = group[0].key
  for (const patch of [
    { speed: 0.8 },
    { voice: 'unknown' },
    { pause: 500 },
    { script: 'stale' },
    { samples: 0 },
    { source: '' },
  ]) {
    const copy = structuredClone(meta)
    Object.assign(copy.clips[key].parts[0], patch)
    assert.throws(() => verifyVolume(group, copy, index, data))
  }
  assert.throws(() => verifyVolume(group, meta, { ...index, [key]: [10, 233] }, data))
  assert.throws(() => verifyVolume(group, meta, index, data.subarray(1)))
})
