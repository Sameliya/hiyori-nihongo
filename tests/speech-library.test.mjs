import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { speechLibrary } from '../server/speech-library.mjs'

const read = (file) => JSON.parse(readFileSync(new URL('../' + file, import.meta.url), 'utf8'))
const { courses, papers } = read('public/library.json')
const digest = (key) => createHash('sha256').update(Buffer.from(key, 'utf8')).digest('hex')
const library = speechLibrary()
const books = Array.from({ length: 10 }, (_, i) => read('content/voice-day' + (i + 1) + '.json'))

test('百站目录与十组现有语音键完全一致，地址只取原键 UTF-8 字节', () => {
  const indexed = new Set()
  for (let i = 1; i <= 10; i++) {
    for (const key of Object.keys(read('src/data/voice-day' + i + '.json'))) indexed.add(key)
  }
  assert.equal(library.size, 3590)
  assert.equal(library.size, indexed.size)
  const counts = {}
  const days = new Set()
  for (const [id, row] of library) {
    assert.match(id, /^[a-f0-9]{64}$/)
    assert.equal(id, row.id)
    assert.equal(id, digest(row.key))
    assert.ok(indexed.delete(row.key), id)
    assert.ok(Object.isFrozen(row))
    assert.ok(['nise', 'kohaku', 'mao'].includes(row.voice))
    counts[row.kind] = (counts[row.kind] ?? 0) + 1
    days.add(row.day)
  }
  assert.equal(indexed.size, 0)
  assert.deepEqual(
    [...days].sort((a, b) => a - b),
    Array.from({ length: 100 }, (_, i) => i + 1),
  )
  assert.deepEqual(counts, {
    conversation: 425,
    grammar: 99,
    speech: 100,
    reading: 100,
    word: 1337,
    example: 1331,
    translation: 98,
    essay: 100,
  })
  // Stable anchors catch changes to punctuation, separators, hashing or normalization.
  assert.ok(
    library.get('5d3f248603b2a8f23d202fb1ecb5af421769096a7b30971ead2c60f62be86fcc')?.key ===
      courses[0].listen[0].jp,
  )
  assert.ok(
    library.get('9e91466c1ebdadd701eda604ca9c189822137066d3d8cc2370fe0a18299c416d')?.kind === 'word',
  )
  assert.ok(
    library.get('efe3eacc5cabdc46d0b2dce7f47dfd5ec773d037918842ae7898598820985e05')?.key ===
      courses[99].japanese,
  )
})

test('对话按人物交替，遇到共用例句优先保留对话，阅读正文不截断', () => {
  const keys = new Set()
  for (const c of courses) {
    const find = (key, kind, text = key) => {
      const row = library.get(digest(key))
      const label = 'D' + c.day + ' ' + kind
      assert.ok(row && row.day === c.day && row.key === key && row.text === text, label)
      if (!keys.has(key)) assert.equal(row.kind, kind, label)
      keys.add(key)
      return row
    }
    const speakers = c.listen.map((l) => find(l.jp, 'conversation').voice)
    assert.equal(new Set(speakers).size, 2)
    for (const [i, v] of speakers.entries()) assert.equal(v, speakers[i % 2])
    find(c.grammar.example, 'grammar')
    find(c.speak[1], 'speech')
    assert.equal(find(c.japanese, 'reading').voice, 'nise')
    for (const w of c.words) {
      const word = find(w.term + '・' + w.reading, 'word', w.term)
      assert.equal(word.voice, 'nise')
      find(w.example, 'example')
    }
    find(c.translation[1], 'translation')
    find(c.essay[2], 'essay')
  }
  assert.equal(keys.size, library.size)
  assert.equal(library.get(digest(courses[6].grammar.example)).kind, 'conversation')
  assert.equal(library.get(digest(courses[0].listen[0].jp)).voice, 'kohaku')
  assert.equal(library.get(digest(courses[1].listen[1].jp)).voice, 'kohaku')
})

test('课内词条只读对应词义的假名，原句采用同卷校读，不夹带词性、权重或注音标记', () => {
  let edits = 0,
    resolved = 0
  const readings = read('content/course-pronunciation.json')
  const vowelEdits = []
  for (const row of library.values()) {
    const { day, kind, text, key, id, spoken } = row
    const calibrated = books[Math.ceil(day / 10) - 1][key]?.text
    assert.ok(typeof calibrated === 'string' && calibrated.length > 0, id)
    assert.ok(
      Object.keys(row).every((k) => ['id', 'day', 'kind', 'text', 'key', 'spoken', 'voice'].includes(k)),
      id,
    )
    assert.ok(/^[\p{Script=Han}ぁ-ゖァ-ヺー々。、！？「」『』・　０-９]+$/u.test(text), id)
    if (kind === 'word') {
      const [term, reading] = key.split('・')
      assert.ok(text === term && spoken && /^[ぁ-ゖァ-ヶー]+$/.test(spoken), id)
      if (spoken !== reading) {
        assert.ok(spoken === calibrated && spoken.includes('ー'), id)
        vowelEdits.push(day)
      }
    } else {
      let expected = calibrated.replaceAll('１０分', 'じゅっぷん')
      for (const [before, after] of Object.entries(readings[day] ?? {}))
        expected = expected.replaceAll(before, after)
      if (expected !== calibrated) resolved++
      assert.equal(spoken ?? text, expected, id)
      assert.ok(/[ぁ-ゖァ-ヺ]/.test(text) && text === key, id)
      if (calibrated !== text) edits++
    }
  }
  assert.equal(edits, 207)
  assert.equal(resolved, 24)
  assert.deepEqual(vowelEdits, [12, 31])
})

test('不收录中文作答说明、私人文字、考试专用键和整段听力材料', () => {
  const contains = (key) => library.has(digest(key))
  for (const c of courses) {
    for (const value of [c.goal, c.zh, c.speak[0], c.translation[0], c.essay[0], c.quiz[2].material])
      assert.ok(!contains(value), 'D' + c.day)
  }
  for (const name of ['trial', 'weekly', 'departure', 'duty', 'press', 'typecase']) {
    const keys = Object.keys(read('public/' + name + '-voice/index.json'))
    assert.ok(!keys.some(contains), name)
  }
  // Two ordinary classroom replies are also used in the historical N4/N5
  // papers. Those papers address individual lines by their literal text.
  const shared = []
  for (const id of ['N1', 'N2', 'N3', 'N4', 'N5']) {
    for (const q of papers[id])
      if (q.bank === '听力' && q.material.includes('\n')) assert.ok(!contains(q.material), id)
    for (const key of Object.keys(read('src/data/voice-exam' + id + '.json'))) {
      const row = library.get(digest(key))
      if (row) shared.push([row.day, row.kind])
    }
  }
  assert.deepEqual(
    shared.sort((a, b) => a[0] - b[0]),
    [
      [3, 'conversation'],
      [40, 'conversation'],
    ],
  )
  for (const value of [
    'N1B-72:line:1',
    'N1C-72:prompt',
    'trial:private',
    'voice/n1-listening.mp3',
    'ユーザーが私的に書いた非公開のメモです。',
    '<speak>テスト</speak>',
    'あ',
  ]) {
    assert.ok(!contains(value))
  }
  const marked = courses[0].listen[0].jp + ' '
  assert.ok(!contains(marked))
  const independent = speechLibrary()
  independent.clear()
  assert.equal(library.size, 3590)
})
