import assert from 'node:assert/strict'
import { closeSync, fstatSync, openSync, readdirSync, readFileSync, readSync } from 'node:fs'
import { test } from 'node:test'
import { toKatakana } from 'wanakana'
import { buildMailbags } from '../scripts/mailbags'
import { bundles } from '../src/advanced/vocabulary'
import { kanaByGlyph } from '../src/data/kana'
import sizes from '../src/data/lexicon-meta.json' with { type: 'json' }
import { type Library, type Word, wordId } from '../src/lib/course'
import { mora, normalize, type useDictionary } from '../src/lib/japanese'

const json = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
const bags = buildMailbags()
const words = bags.flatMap((b) => b.words)
const index = new Map(words.map((w) => [wordId(w), w]))
const { courses } = json<Library>('public/library.json')
const glossary = json<Word[]>('public/glossary.json')
const lessons = new Set(courses.flatMap((c) => c.words.map(wordId)))
const practice = new Set(bundles.flatMap((b) => b.terms.map((w) => w.term + '・' + w.reading)))

test('百个独立词袋按天排列，保留 4290 个不重复的词形和读音组合', () => {
  assert.equal(bags.length, 100)
  assert.equal(words.length, 4290)
  assert.equal(index.size, words.length)
  assert.deepEqual(buildMailbags(), bags)
  for (const [i, bag] of bags.entries()) {
    assert.equal(bag.day, i + 1)
    assert.ok(bag.words.length > 0)
    for (const w of bag.words) {
      assert.equal(w.day, bag.day)
      for (const field of [w.term, w.reading, w.pos, w.zh, w.example]) assert.ok(field.trim(), wordId(w))
      assert.doesNotMatch(w.pos, /N[1-5]/)
      if (w.accent != null) {
        assert.ok(
          Number.isInteger(w.accent) && w.accent >= 0 && w.accent <= mora(w.reading).length,
          wordId(w),
        )
      }
    }
  }
  assert.deepEqual(
    ['课内', '加练', '课文', '扩充'].map((o) => words.filter((w) => w.origin === o).length),
    [1337, 22, 1705, 1226],
  )
})

test('课内先于加练，加练先于语境词，原始课次及各自释义随词保留', () => {
  for (const { day, words } of courses) {
    for (const w of words) {
      const entry = index.get(wordId(w))!
      assert.equal(entry.origin, '课内')
      assert.equal(entry.day, day)
      assert.deepEqual(
        [entry.zh, entry.pos, entry.example, entry.accent],
        [w.zh, w.pos, w.example, w.accent],
      )
    }
  }
  assert.equal(practice.size, 25)
  assert.deepEqual(
    [...practice].filter((key) => lessons.has(key)).sort(),
    ['大幅・おおはば', '戻す・もどす', '踏まえる・ふまえる'].sort(),
  )
  for (const { day, terms } of bundles) {
    for (const w of terms) {
      const key = w.term + '・' + w.reading
      if (lessons.has(key)) continue
      const entry = index.get(key)!
      assert.deepEqual([entry.day, entry.origin, entry.zh, entry.example], [day, '加练', w.zh, w.example])
    }
  }
  assert.equal(index.get('補う・おぎなう')?.day, 88)
  for (const w of glossary) {
    if (lessons.has(wordId(w)) || practice.has(wordId(w))) continue
    const entry = index.get(wordId(w))!
    assert.deepEqual([entry.day, entry.origin, entry.pos, entry.zh], [w.day, '课文', w.pos, w.zh])
  }
})

test('仅取教学词典前 3054 项的未收录词，按原词频顺序均匀分配', () => {
  const dictionary = json<Parameters<typeof useDictionary>[0]>('public/dictionary.json')
  const count = sizes.core + sizes.usage
  assert.equal(count, 3054)
  const prior = new Set([...lessons, ...practice, ...glossary.map(wordId)])
  const expected = dictionary
    .slice(0, count)
    .filter(([term, reading]) => !prior.has(term + '・' + reading))
  const extra = bags.map((b) => b.words.filter((w) => w.origin === '扩充'))
  assert.ok(extra.every((group) => group.length === 12 || group.length === 13))
  assert.deepEqual(
    extra.flat().map((w) => [w.term, w.reading, w.zh, w.pos, w.example, w.accent ?? null]),
    expected,
  )
})

test('所有读音可用假名录入，片假名转换保留促音、拗音、小元音和长音', () => {
  const loanMora = new Set(['うぇ', 'てぃ', 'じぇ', 'ふぁ', 'ちぇ', 'ふぃ'])
  for (const w of words) {
    assert.match(w.reading, /^[ぁ-ゖー]+$/u, wordId(w))
    assert.equal(normalize(toKatakana(w.reading)), w.reading, wordId(w))
    for (const part of mora(w.reading)) {
      assert.ok(kanaByGlyph.has(part) || loanMora.has(part), wordId(w) + ' ' + part)
    }
  }
  for (const [a, b] of [
    ['ふあん', 'ふぁん'],
    ['いっ', 'い'],
    ['ぢ', 'じ'],
    ['づ', 'ず'],
    ['きょ', 'きよ'],
    ['かー', 'か'],
  ]) {
    assert.notEqual(normalize(a), normalize(b))
  }
})

test('同字异读有独立词音键，同一词袋中也能用例句区分', () => {
  const terms = new Map<string, Word[]>()
  for (const w of words) terms.set(w.term, [...(terms.get(w.term) ?? []), w])
  const polyphones = [...terms.values()].filter((group) => group.length > 1)
  assert.equal(polyphones.length, 24)
  for (const group of polyphones) {
    assert.equal(new Set(group.map((w) => w.reading)).size, group.length)
    assert.equal(new Set(group.map((w) => w.example)).size, group.length, group[0].term)
  }
  assert.match(index.get('行っ・おこなっ')!.example, /サービスは行って/)
  assert.match(index.get('行っ・いっ')!.example, /京都に行った/)
  assert.match(index.get('得る・うる')!.example, /持ち得る/)
  assert.match(index.get('得る・える')!.example, /同意を得た/)
  assert.match(index.get('店・てん')!.example, /菓子店/)
  assert.match(index.get('月・つき')!.example, /月に二回/)
})

test('每个词音与完整例句都有可定位的独立 MP3 片段，包含旅行补录包', () => {
  const missing = new Set(words.flatMap((w) => [wordId(w), w.example]))
  const sources = readdirSync('src/data')
    .filter((name) => /^voice-.*\.json$/.test(name))
    .map((name) => ['src/data/' + name, 'public/voice/' + name.slice(6, -5) + '.pack'])
  sources.push(['public/travel-voice/index.json', 'public/travel-voice/data.pack'])
  const header = Buffer.alloc(3)
  for (const [file, pack] of sources) {
    const manifest = json<Record<string, [number, number]>>(file)
    const fd = openSync(pack, 'r')
    try {
      const bytes = fstatSync(fd).size
      for (const [key, [offset, size]] of Object.entries(manifest)) {
        if (!missing.has(key)) continue
        assert.ok(
          Number.isInteger(offset) &&
            offset >= 0 &&
            Number.isInteger(size) &&
            size > 650 &&
            offset + size <= bytes,
          key,
        )
        assert.equal(readSync(fd, header, 0, 3, offset), 3, key)
        assert.ok(
          header.toString('ascii') === 'ID3' || (header[0] === 0xff && (header[1] & 0xe0) === 0xe0),
          key,
        )
        missing.delete(key)
      }
    } finally {
      closeSync(fd)
    }
  }
  assert.deepEqual([...missing], [])
})
