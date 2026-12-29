import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { wordId, type Word } from '../src/lib/course'
import type { Cabinet, Sort } from '../src/typecase/types'
import { buildMailbags } from './mailbags'
import type { Mailbag } from '../src/postoffice/types'

const raw = (file: string) => readFileSync('content/typecase/' + file, 'utf8').trimEnd()
const rows = (file: string) =>
  raw(file)
    .split(/\r?\n/)
    .map((row) => row.split('|'))
export const inventory = [...raw('joyo.txt')]
// One alphabet per exercise. These pairs have alternative spellings and are
// deliberately kept on different trays, even if a hint appears disambiguating.
const separate = [
  '叱𠮟',
  '唄歌',
  '薫香',
  '付附',
  '摩磨',
  '剝剥',
  '頰頬',
  '噴吹',
  '塡填',
  '濫乱',
  '糧料',
  '錬練',
  '採取',
  '替代',
  '作造創',
  '付着',
  '見観看',
  '聞聴',
  '思想',
  '向迎',
  '登上昇',
  '乗載',
  '映写',
  '借貸',
  '進勧薦',
  '合会遭',
  '空開明',
  '測計量',
  '乾干',
  '異違',
  '返帰',
  '終仕',
  '中仲',
  '話放',
  '広拡',
  '暖温',
  '早速',
  '優易',
  '直治',
  '留止泊',
  '引弾',
  '良善',
  '捨棄',
  '赤紅',
  '町街',
  '子児',
  '怖恐',
  '越超',
  '王玉',
  '持保',
  '場所',
  '変替換',
  '森林',
  '行往',
  '収納',
  '効利',
  '決定',
  '答応',
  '沈静',
  '平衡',
  '年歳',
  '焼炊',
]
export function differs(a: Sort, b: Sort) {
  const x = a.glyph,
    y = b.glyph
  return (
    x !== y &&
    !separate.some((f) => f.includes(x) && f.includes(y)) &&
    a.word.reading !== b.word.reading &&
    !a.word.term.includes(y) &&
    !b.word.term.includes(x)
  )
}

export function loadSorts(bags: Mailbag[] = buildMailbags()) {
  const office = new Map(bags.flatMap((b) => b.words).map((w) => [wordId(w), w]))
  const items = new Map<string, Sort>()
  const variants = new Map(rows('readings.tsv').map(([w, ...values]) => [w, values]))
  const def: Record<string, string> = {
    傾ける: '侧耳倾听，认真听取',
    腰: '腰。句中指坐下休息',
    灯: '灯光，灯火',
    内容: '内容，邮件里写的事',
    七: '数字七',
    触れる: '碰到，触及',
    短編: '短片，短篇作品',
  }
  function add(glyph: string, word: Word, source: Sort['source']) {
    const { term, reading, zh, example } = word
    assert(!items.has(glyph) && inventory.includes(glyph), 'Unknown/duplicate type: ' + glyph)
    assert.equal(term.split(glyph).length, 2, term)
    assert.equal(example.split(term).length, 2, example)
    assert.equal(example.split(glyph).length, 2, example)
    assert.ok(zh && term.length <= 10 && /^[ぁ-ゖー]{1,16}$/u.test(reading), term)
    const readings = variants.get(term)
    if (readings) {
      variants.delete(term)
      assert.ok(!readings.includes(reading) && readings.every((r) => /^[ぁ-ゖー]+$/u.test(r)), term)
    }
    items.set(glyph, {
      glyph,
      word: { ...word, zh: def[term] ?? zh },
      ...(readings ? { readings } : {}),
      source,
    })
  }
  for (const [glyph, term, reading] of rows('seen.tsv')) {
    const w = office.get(term + '・' + reading)
    assert(w, 'Missing travel word: ' + term)
    const { origin, ...word } = w
    add(glyph, word, '旅途')
  }
  assert.equal(items.size, 1152)
  for (let file = 1; file <= 12; file++) {
    const batch = rows('case' + String(file).padStart(2, '0') + '.tsv')
    assert.equal(batch.length, 82)
    for (const row of batch) {
      assert.equal(row.length, 5)
      const [glyph, term, reading, zh, example] = row
      assert(!office.has(term + '・' + reading), term)
      assert(
        [...example].length >= 10 && [...example].length <= 42 && /^[^。！？]+[。？]$/u.test(example),
        example,
      )
      add(glyph, { term, reading, zh, example, pos: '活字房', day: 0 }, '补充')
    }
  }
  assert.deepEqual([...variants.keys()], [])
  assert.equal(items.size, 2136)
  assert.equal(inventory.length, 2136)
  for (const key of ['term', 'example'] as const)
    assert.equal(new Set([...items.values()].map((i) => i.word[key])).size, 2136, key)
  return items
}

// The authored order is a durable part of the progress format. Do not silently
// change an existing player's group when updating a definition or recording.
export function buildCabinets(bags?: Mailbag[]): Cabinet[] {
  const items = loadSorts(bags)
  const used = new Set<string>()
  const days = raw('drawers.txt').split(/\r?\n/)
  assert.equal(days.length, 100)
  const cabinets = days.map((keys, i) => {
    const day = i + 1
    const glyphs = [...keys]
    assert([20, 24].includes(glyphs.length), 'Day ' + day)
    const trays = Array.from({ length: glyphs.length / 4 }, (_, index) => {
      const sorts: Sort[] = []
      for (const letter of glyphs.slice(index * 4, index * 4 + 4)) {
        const token = items.get(letter)
        assert(token && !used.has(letter), letter)
        assert(
          sorts.every((other) => differs(other, token)),
          letter,
        )
        used.add(letter)
        sorts.push({ ...token, word: { ...token.word, day: token.word.day || day } })
      }
      return { day, index, sorts }
    })
    return { day, trays }
  })
  assert.equal(used.size, inventory.length)
  return cabinets
}
