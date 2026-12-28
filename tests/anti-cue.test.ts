import assert from 'node:assert/strict'
import { test } from 'node:test'
import { kana, kanaByGlyph } from '../src/data/kana'
import { routes, spokenOptions } from '../src/lib/course'
import { parseExam } from '../scripts/parse'
import { evaluateOrder } from '../scripts/answer-bias'

test('假名读音题的易混项不应再指向同一个罗马音', () => {
  for (const g of kana) assert.notEqual(kanaByGlyph.get(g.near)?.romaji, g.romaji, g.glyph)
})
test('全卷选项长度盲猜不能取代判断，越长越短两种偏置均防退化', () => {
  for (const { level } of routes) {
    const q = parseExam(level)
    for (const flag of ['long', 'short'] as const) {
      const result = evaluateOrder(level, q, flag, 240)
      assert.ok(result.mean < 60, level + ' ' + flag + ' ' + result.mean)
    }
    for (const item of q) {
      if (!spokenOptions(item)) assert.equal(item.answers.length, 4, item.id)
      if (item.prompt.includes('★')) {
        assert.equal(item.prompt.match(/★/g)?.length, 1, item.id)
        assert.equal(item.prompt.match(/＿＿/g)?.length, 3, item.id)
      }
    }
  }
})
test('保留 N1 两个歧义题的修复，不能用同义说法设陷阱', () => {
  const n = parseExam('N1')
  const q = n.find((item) => item.prompt.includes('白紙に（'))!
  assert.ok(q.answers.includes('戻す'))
  assert.ok(!q.answers.includes('返す'))
  assert.ok(n[36].prompt.includes('付属の'))
})
