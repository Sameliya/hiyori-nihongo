import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { correctOutput, hasGrammar } from '../src/lib/correction'
import { useRuby } from '../src/lib/japanese'
import type { Library } from '../src/lib/course'
import { analyze } from '../src/lib/morphology/lex'
import { grammarTargets, findConstruction } from '../src/lib/morphology/grammar'
import { examples } from './writing-cases'
const { courses } = JSON.parse(readFileSync('public/library.json', 'utf8')) as Library
useRuby(JSON.parse(readFileSync('public/furigana.json', 'utf8')))

test('百课目标均有独立构式规则，每课另用两组正反例并拒绝语法标签和残片', () => {
  assert.deepEqual([...grammarTargets].sort(), courses.map((c) => c.grammar.name).sort())
  assert.deepEqual(
    examples.map(([n]) => Number(n)),
    courses.map((c) => c.day),
  )
  const failures: string[] = []
  for (const [n, ...phrases] of examples) {
    const d = courses[Number(n) - 1]
    assert.equal(phrases.length, 4)
    assert.equal(new Set(phrases).size, 4)
    for (const [i, line] of phrases.entries()) {
      assert(
        ![d.grammar.example, d.translation[1], ...d.criteria.contrast].includes(line),
        '重复教材句子 ' + line,
      )
      const matched = hasGrammar(d, line)
      const result = correctOutput(d, '造句', line)
      if (matched !== i < 2 || result.form !== (i < 2 ? 'ready' : 'revise'))
        failures.push(
          [
            n,
            line,
            matched,
            result.form,
            ...result.warnings,
            ...result.details.flatMap((t) => t.notes),
          ].join(' '),
        )
      if (i < 2) {
        const proof = findConstruction(d.grammar.name, analyze(line))
        if (
          !proof ||
          proof.end <= proof.start ||
          !proof.basis ||
          line.normalize('NFKC').slice(proof.start, proof.end) !== proof.surface
        )
          failures.push(n + ' 证据定位失败 ' + line)
      }
      assert.equal(result.semantics, 'unverified')
    }
    const label = d.grammar.name.replace(/～/g, '')
    for (const bare of [
      label + '。',
      '「' + label + '」の意味は何ですか。',
      'あいうえお' + label + 'あいうえお。',
    ]) {
      if (correctOutput(d, '造句', bare).form !== 'revise') failures.push(n + ' 误收语法标签 ' + bare)
    }
  }
  assert.deepEqual(failures, [])
})
test('接续必须连到匹配的词元，不能靠同一假名或助词的字面命中', () => {
  for (const [day, wrong, right] of [
    [4, '机の上に鍵がいます。', '机の上に鍵があります。'],
    [4, '部屋に犬があります。', '部屋に犬がいます。'],
    [8, '駅まで電車で行きます。', '駅で電車を待ちます。'],
    [8, '鉛筆で手紙を書きました。', '喫茶店で手紙を書きました。'],
    [12, '駅まで歩きてください。', '駅まで歩いてください。'],
    [12, '本を読みてください。', '本を読んでください。'],
    [12, '水を飲んてください。', '水を飲んでください。'],
    [17, '庭には鳥が飛んであります。', '門には旗が飾ってあります。'],
    [22, '私が妹に道を教えてくれました。', '私が駅に着くと、父が迎えに来てくれました。'],
    [31, '彼は今日来るそうです。', '彼は今日来そうです。'],
    [63, '結果は努力次第です。', '原稿が届き次第、研究室へお送りします。'],
    [94, '明日の会議にはなるべく早く行く予定です。', '調査結果を公表すべく、会議の準備を進めた。'],
    [
      95,
      '録音をそのまま公開しないまでも。',
      '全員は参加できないまでも、各部署から一人は参加してほしい。',
    ],
  ] as const) {
    const d = courses[day - 1]
    assert.equal(correctOutput(d, '造句', wrong).form, 'revise', wrong)
    assert.equal(correctOutput(d, '造句', right).form, 'ready', right)
  }
})
test('同形异义、五段音便、指定词屈折及近形词的边界', () => {
  const signals = analyze('図書館に行って本を読んだ。')
  assert(signals.tokens.some((t) => t.text === '読んだ' && t.lemma === '読む' && t.form === 'past'))
  assert(signals.left[7].some((t) => t.lemma === '行く' && t.form === 'te'))
  const d = courses[7]
  const write = d.words.find((w) => w.term === '書く')!
  const pencil = d.words.find((w) => w.term === 'はがき')!
  assert.equal(correctOutput(d, '造句', '図書館で手紙を書いた。', write).form, 'ready')
  assert.equal(correctOutput(d, '造句', '図書館で本を読んだ。', write).form, 'revise')
  assert.equal(correctOutput(d, '造句', '駅前の喫茶店ではがきを書いた。', pencil).form, 'ready')
  assert.equal(correctOutput(d, '造句', '図書館で教科書を読みます。', write).form, 'revise')
  const moved = correctOutput(courses[11], '造句', '駅でバスを降りてください。')
  assert.equal(moved.form, 'ready')
  assert.equal(moved.details[0].notes.length, 0)
})
test('段落中引用的句号不截断宿主，作文只报告形式证据和待核对内容', () => {
  const day = courses[94]
  const original = correctOutput(day, '作文', day.essay[2])
  assert.equal(original.semantics, 'unverified')
  assert.equal(original.form, 'ready')
  assert(original.evidence.every((e) => e.match))
  assert.equal(
    correctOutput(day, '作文', day.essay[2].replace('しないまでも', 'する必要はないが')).form,
    'revise',
  )
  const cited = correctOutput(day, '作文', '私は「全て記録したいです。」と答えた。次の人は反対した。')
  assert.equal(cited.details.length, 2)
  assert.equal(cited.details[0].sentence, '私は「全て記録したいです。」と答えた。')
  const copied = correctOutput(courses[99], '作文', day.essay[2])
  assert.equal(copied.form, 'revise')
  assert.match(copied.warnings.join(' '), /あっての/)
  assert.doesNotMatch(copied.warnings.join(' '), /任选/)
  const neither = correctOutput(
    courses[99],
    '作文',
    day.essay[2].replace('しないまでも', 'する必要はないが'),
  )
  assert.match(neither.warnings.join(' '), /任选/)
  assert.match(neither.warnings.join(' '), /あっての/)
})
