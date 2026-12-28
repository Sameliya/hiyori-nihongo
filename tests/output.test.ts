import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { correctOutput, hasGrammar } from '../src/lib/correction'
import { useRuby, compareText, normalize, mora, kanaOf } from '../src/lib/japanese'
import { type Library } from '../src/lib/course'
const { courses } = JSON.parse(readFileSync('public/library.json', 'utf8')) as Library
useRuby(JSON.parse(readFileSync('public/furigana.json', 'utf8')))
test('所有课内示范句、翻译、复述和范文不应被误判，空白或重复片段不能完成', () => {
  const failures: string[] = []
  for (const d of courses) {
    for (const [type, t] of [
      ['造句', d.grammar.example],
      ['翻译', d.translation[1]],
      ['作文', d.essay[2]],
      ['复述', d.speak[1]],
    ] as const) {
      const r = correctOutput(d, type, t)
      if (!r.passed)
        failures.push([d.day, type, ...r.warnings, ...r.details.flatMap((s) => s.notes)].join(' '))
      for (const bad of [
        '',
        '  ',
        '<b>123</b>',
        'abcd'.repeat(2500),
        'あ'.repeat(300),
        'ああ。'.repeat(100),
      ]) {
        if (correctOutput(d, type, bad).passed) failures.push(d.day + ' ' + type + ' 接受无意义输入')
      }
    }
  }
  assert.deepEqual(failures, [])
})
test('造句检验成对出现的语法，位置词与はがき的边界', () => {
  assert.equal(hasGrammar(courses[0], '林です。'), false)
  assert.equal(hasGrammar(courses[7], '喫茶店ではがきを書きます。'), true)
  assert.equal(hasGrammar(courses[7], 'これは店ではありません。'), false)
  assert.equal(hasGrammar(courses[18], '休日は本を読んだりします。'), false)
  assert.equal(hasGrammar(courses[18], '本を読んだり、泳いだりしました。'), true)
  assert.equal(hasGrammar(courses[56], '水さえ。'), false)
  assert.equal(hasGrammar(courses[56], '水さえあれば、何とかなる。'), true)
})
test('听写对全半角和日文标点宽容，不能抹掉长短、促音、清浊与助词', () => {
  assert.ok(compareText('ｶﾞｯｺｳ。', 'がっこう').exact)
  for (const [x, y, reason] of [
    ['かき', 'かぎ', '浊点'],
    ['びよういん', 'びょういん', '小写'],
    ['ビル', 'ビール', '长音'],
    ['きて', 'きって', '促音'],
    ['ほんをよむ', 'ほんおよむ', '助词'],
    ['から', 'かんら', '拨音'],
  ]) {
    const r = compareText(x, y)
    assert.ok(
      !r.exact && r.distance === 1 && r.diffs[0].note.includes(reason),
      x + ' ' + r.diffs[0]?.note,
    )
  }
  assert.equal(normalize('ワタシ、ハ。リン デス'), 'わたしはりんです')
  assert.deepEqual(mora('しゅっぱつ'), ['しゅ', 'っ', 'ぱ', 'つ'])
  assert.equal(kanaOf('私はリンです。'), 'わたしはリンです。')
  assert.ok(compareText('わたしはりんです', '私はリンです。').exact)
  assert.ok(!compareText('わたしわりんです', '私はリンです。').exact)
})
test('听写原文与注音均能提交', () => {
  for (const d of courses)
    for (const { jp } of d.listen) {
      assert.equal(compareText(jp, jp).exact, true, jp)
      assert.equal(compareText(kanaOf(jp), jp).exact, true, jp)
    }
})
test('每个分句单独标出错误和可操作修正', () => {
  const result = correctOutput(courses[0], '作文', 'こんにちわ。私わ林です。昨日、楽しいでした。')
  assert.equal(result.passed, false)
  assert.equal(result.details.length, 3)
  assert.deepEqual(
    result.details.map((d) => d.edited),
    ['こんにちは。', '私は林です。', '昨日、楽しかったです。'],
  )
})
test('逐课正反辨析句检索目标语法，有足够的词形与接续信息', () => {
  for (const d of courses) {
    const [example, comparison] = d.criteria.contrast
    assert.equal(hasGrammar(d, example), true, d.day + ' ' + example)
    assert.equal(hasGrammar(d, comparison), false, d.day + ' ' + comparison)
    assert.equal(correctOutput(d, '造句', example).passed, true, d.day + ' ' + example)
    assert.equal(hasGrammar(d, d.translation[1]), true, d.day + ' translation')
    for (const [type, value] of [
      ['复述', d.speak[1]],
      ['作文', d.essay[2]],
    ] as const) {
      const report = correctOutput(d, type, value)
      assert.equal(report.evidence.length, 3)
      assert.ok(
        report.evidence.every((c) => c.match),
        d.day + ' ' + type,
      )
    }
  }
})
test('单词限制、日中迁移风险、样态与传闻的前接判断', () => {
  const answers = correctOutput(
    courses[0],
    '造句',
    '私は留学生です。',
    courses[0].words.find((w) => w.term === '会社員'),
  )
  assert.equal(answers.passed, false)
  assert.match(answers.warnings.join(''), /会社員/)
  assert.ok(hasGrammar(courses[30], 'この料理はおいしそうです。'))
  assert.ok(!hasGrammar(courses[30], 'この料理はおいしいそうです。'))
  assert.ok(hasGrammar(courses[30], '結局、弟も買いそうです。'))
  assert.ok(!hasGrammar(courses[2], 'その人は友達です。'))
  assert.ok(hasGrammar(courses[3], '郵便局の前に赤いポストがあります。'))
})
test('每轮对话都有一处可判定的缺口，不会把助词或标点变成空答案', async () => {
  const { gapFor } = await import('../src/lib/japanese')
  for (const d of courses)
    for (const { jp } of d.listen) {
      const answer = gapFor(jp, d)
      assert.ok(answer.prompt.includes('＿'), jp)
      assert.ok(/[ぁ-ゖァ-ヺ一-龯]/.test(answer.answer), jp)
      assert.ok(compareText(answer.reading, answer.answer, answer.reading).exact, jp)
    }
})
