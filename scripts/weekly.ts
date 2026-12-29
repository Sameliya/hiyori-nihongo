import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import {
  bossDays,
  bossPaper,
  type Bank,
  type Course,
  type PinNote,
  type Question,
  type WeekBank,
} from '../src/lib/course.ts'

export type WeekItem = {
  day: number
  bank: Exclude<Bank, '词汇'>
  material: string[]
  prompt: string
  choices: string[]
  correct: number
  why: string
}
export type WeekSheet = {
  end: number
  title: string
  postscript: Omit<PinNote, 'grammar' | 'help'>
  items: WeekItem[]
}
export const weekSource = (end: number): WeekSheet =>
  JSON.parse(readFileSync('content/weekly/' + String(end).padStart(2, '0') + '.json', 'utf8'))
export const weeklyAudioKey = (day: number) => 'weekly:' + day
function transfer(item: WeekItem, lesson: Course, position: number): Question {
  const { day, bank, material, prompt, choices, correct, why } = item
  const expected = (['阅读', '语法', '听力'] as const)[position % 3]
  const label = 'Week ' + day
  assert.equal(day, lesson.day, label)
  assert.equal(bank, expected, label)
  assert.ok(Array.isArray(material) && material.every((x) => x.trim() === x && x.length), label)
  assert.ok(prompt.trim().length > 4 && why.length >= 30, label)
  assert.ok(
    choices.length === 4 && new Set(choices).size === 4 && choices.every((t) => t.trim() === t && !!t),
    label,
  )
  assert.ok(Number.isInteger(correct) && correct >= 0 && correct < 4, label)
  assert.notEqual(prompt, lesson.quiz[position % 3].prompt, label)
  if (bank === '语法') {
    assert.equal(material.length, 0, label)
    assert.equal(prompt.split('（　）').length, 2, label)
  } else {
    assert.ok(material.length > 0, label)
    assert.notEqual(material.join(''), lesson.japanese, label)
    assert.notEqual(material.join(''), lesson.listen.map((s) => s.jp).join(''), label)
  }
  // Keep the lesson number as a source tag. No help, answer index or text
  // from this new situation is attached to the lesson payload.
  return {
    id: 'weekly-' + day,
    day,
    bank,
    type: bank === '阅读' ? '短文理解' : bank === '语法' ? '句式应用' : '听后判断',
    instruction:
      bank === '阅读'
        ? '文章を読んで、問いに答えてください。'
        : bank === '语法'
          ? '（　）に入れるのに最もよいものを一つ選んでください。'
          : '話を聞いて、最もよい答えを一つ選んでください。',
    prompt,
    material: material.join('\n'),
    answers: [choices[correct], ...choices.filter((_, i) => i !== correct)],
    why,
  }
}

export function weeks(courses: Course[]): WeekBank {
  const classic = JSON.parse(readFileSync('content/weekly-legacy.json', 'utf8')) as Record<
    string,
    Question[]
  >
  return Object.fromEntries(
    bossDays.map((end) => {
      const w = weekSource(end),
        id = 'boss' + end
      assert.equal(w.end, end)
      assert.equal(w.items.length, 7)
      assert(w.title.trim())
      const note = w.postscript
      assert(Number.isInteger(note.day) && note.day > end - 7 && note.day <= end)
      for (const field of [note.intro, note.cue, note.jp, note.reading, note.zh, note.focus]) {
        assert(field.length > 1 && field.trim() === field)
      }
      assert.equal(note.jp.split(note.focus).length, 2)
      assert(/^[ぁ-ゖー、。！？「」]+$/u.test(note.reading))
      const { name, meaning, example, zh } = courses[note.day - 1].grammar
      const postscript = { ...note, grammar: name, help: { meaning, example, zh } }
      const original = bossPaper(end, courses)
      const questions = original.map((q, i) =>
        i % 2 ? q : transfer(w.items[i / 2], courses[end - 7 + i / 2], i / 2),
      )
      const previous = classic[id]
      assert.equal(previous.length, questions.length)
      for (const [i, q] of questions.entries()) {
        assert.equal(q.day, previous[i].day)
        assert.equal(q.bank, previous[i].bank)
        assert.equal(q.answers.length, previous[i].answers.length)
      }
      return [id, { title: w.title, postscript, questions, previous }]
    }),
  )
}
