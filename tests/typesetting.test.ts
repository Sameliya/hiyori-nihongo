import test from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { rubyUnits, readingGroups, paragraphStarts } from '../src/lib/typesetting'
import { type Segment } from '../src/lib/japanese'
import { parseReadings } from '../src/lib/workshops'
const intro = JSON.parse(readFileSync('content/intro-ruby.json', 'utf8')) as Record<string, Segment[]>[]
test('短语注音跟随文中的读法，不能把字卡上的音读移到动词上', () => {
  function yomi(n: number, s: string) {
    return intro[n - 1][s].map((x) => x[1] || x[0]).join('')
  }
  assert.equal(yomi(2, 'この箱は何ですか。'), 'このはこはなんですか。')
  assert.equal(yomi(6, '七時に出ます'), 'しちじにでます')
  assert.equal(yomi(13, '着ています'), 'きています')
  assert.equal(yomi(13, '着ます'), 'きます')
})
test('词内送假名与词尾助动词边界不会污染原文', () => {
  assert.deepEqual(rubyUnits('聞き書き', 'ききがき'), [
    { base: '聞', reading: 'き' },
    { base: 'き' },
    { base: '書', reading: 'が' },
    { base: 'き' },
  ])
  assert.deepEqual(rubyUnits('十一', 'じゅういち'), [{ base: '十一', reading: 'じゅういち' }])
  const phrase: Segment[] = [
    ['かけ', '', 'かける'],
    ['て'],
    ['渡っ', 'わたっ', '渡る'],
    ['た'],
    ['人', 'ひと'],
    ['が'],
    ['い', '', 'いる'],
    ['た'],
  ]
  assert.deepEqual(
    readingGroups(phrase).map((t) => t[0]),
    ['かけて', '渡った', '人', 'が', 'いた'],
  )
  assert.deepEqual(
    [...paragraphStarts('「話はここまで。」それから考えた。', [1])],
    ['「話はここまで。」'.length],
  )
})
test('入声卡保留 p/t/k 三类的分别和实际变体，输入以熟词读法为准', () => {
  const { items } = parseReadings(readFileSync('content/sound-laws.txt', 'utf8'))
  for (const [term, group, yomi] of [
    ['習慣', 'p', 'しゅうかん'],
    ['合併', 'p', 'がっぺい'],
    ['質問', 't', 'しつもん'],
    ['直接', 'k', 'ちょくせつ'],
    ['出発', 't', 'しゅっぱつ'],
  ]) {
    const w = items.find((e) => e.term === term)!
    assert.equal(w.group, group)
    assert.equal(w.reading, yomi)
  }
})
