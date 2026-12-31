import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import { stationPlans } from '../content/station'
import { packets } from '../content/trial'
import { trips } from '../content/journey'
import { coaching } from '../content/repair'
import { society } from '../content/edition/society'
import { science } from '../content/edition/science'
import { business } from '../content/edition/business'
import { debate } from '../content/edition/debate'
import { readSources } from '../scripts/parse'
import { examName } from '../src/lib/exam'
import { activityLabel, feedbackLabel } from '../src/lib/feedbackLabels'
import { chapterLabel, lessonHeadings, stationLabel, taskLabel } from '../src/station/terminology'

// Keep this check on the display side of the boundary. Course manuscripts,
// Japanese examples, answer keys and historical search terms retain their wording.
const banned =
  /道场|工坊|防坑表|训练馆|核心新知|分级精读|主动写作|脱稿复述|推演|能力档案|阶段模拟考|优先补强|！/u
const outline = /^(说清|分清|辨清|读懂|看懂|点明|描述|说明|区分|写出|识别|判断)/u

function check(text: string, location: string) {
  assert.doesNotMatch(text, banned, location + '　' + text)
  assert.doesNotMatch(text, outline, location + '　' + text)
}

test('百站标题互不重复，汉字标题为二至六字，日文短语最多八字', () => {
  assert.equal(stationPlans.length, 100)
  assert.equal(new Set(stationPlans.map((item) => item.topic)).size, 100)
  for (const { day, topic } of stationPlans) {
    check(topic, stationLabel(day))
    assert.match(topic, /^[\p{Script=Han}ぁ-ヺー]+(?:，[\p{Script=Han}ぁ-ヺー]+)?$/u)
    const length = Array.from(topic.replace('，', '')).length
    assert(length >= 2 && length <= (/[ぁ-ヺ]/u.test(topic) ? 8 : 6), topic)
    assert.doesNotMatch(chapterLabel(day), /[·。！]/)
    assert.doesNotMatch(taskLabel(day), /[·。！]/)
  }
  assert.deepEqual(
    stationPlans.slice(0, 3).map((s) => s.topic),
    ['自我介绍', '这把伞，那把伞', '谁的船票'],
  )
  assert.deepEqual([taskLabel(1), taskLabel(2)], ['送回车票', '取回雨伞'])
  assert.deepEqual(['N1', 'N1B', 'N1C', 'N5', 'boss7'].map(examName), [
    'N1 模拟考（A 卷）',
    'N1 模拟考（B 卷）',
    'N1 模拟考（C 卷）',
    'N5 模拟卷（九州）',
    '周测（第 1 周）',
  ])
})

test('课程和委托里的按钮与自查标签用短名称，显示替换不能合并两个选项', () => {
  for (const d of readSources().courses) {
    const name = stationLabel(d.day)
    for (const title of [d.grammar.tag, d.culture[0]]) check(lessonHeadings[title] ?? title, name)
    for (const c of [...d.criteria.speech, ...d.criteria.writing]) {
      const caption = feedbackLabel(c.title)
      check(caption, name)
      assert(caption.length > 0 && caption.length <= 10 && !caption.endsWith('。'), caption)
    }
    check(activityLabel(d.speak[0]), name)
    for (const q of d.quiz) {
      const options = q.answers.map(activityLabel)
      assert.equal(new Set(options).size, new Set(q.answers).size, name)
      for (const answer of options) check(answer, name)
    }
  }
  for (const trip of trips) {
    const name = stationLabel(trip.day)
    for (const echo of trip.echoes) check(activityLabel(echo.prompt), name)
    for (const beat of [...trip.scenes, trip.fork.other]) {
      for (const note of [beat.win, beat.hint, beat.miss]) check(activityLabel(note), name)
      if (beat.mode === 'dial') continue
      const labels = beat.items.map(activityLabel)
      assert.equal(new Set(labels).size, new Set(beat.items).size, name)
      for (const text of labels) check(text, name)
    }
  }
  for (const row of Object.values(coaching).flat()) {
    if ('prompt' in row) check(activityLabel(row.prompt), '考后练习')
  }
  for (const packet of packets) check(packet.name, '短卷')
  for (const entry of [...society, ...science, ...business, ...debate]) check(entry.title, entry.id)
})

test('界面文案不含旧称、提纲式开头或感叹号，搜索别名和匹配键除外', () => {
  for (const file of readdirSync('src', { recursive: true, encoding: 'utf8' })) {
    if (!/\.tsx?$/.test(file) || file.endsWith('.d.ts')) continue
    const source = ts.createSourceFile(file, readFileSync('src/' + file, 'utf8'), ts.ScriptTarget.Latest)
    function visit(node: ts.Node) {
      if (
        file.endsWith('Tools.tsx') &&
        ts.isVariableDeclaration(node) &&
        node.name.getText(source) === 'aliases'
      )
        return
      // The first element of a caption pair is the unmodified lookup key.
      if (
        file.endsWith('feedbackLabels.ts') &&
        ts.isArrayLiteralExpression(node) &&
        node.elements.length === 2 &&
        ts.isStringLiteral(node.elements[0])
      ) {
        visit(node.elements[1])
        return
      }
      if (
        ts.isStringLiteralLike(node) ||
        ts.isJsxText(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)
      ) {
        const text = node.text.trim()
        if (text && text !== '。！？!?' && (banned.test(text) || outline.test(text))) {
          check(
            text,
            file + ' L' + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1),
          )
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
})
