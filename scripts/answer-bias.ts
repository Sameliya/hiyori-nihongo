import { writeFileSync, mkdirSync } from 'node:fs'
import { grade, shuffle } from '../src/lib/exam'
import { routes, spokenOptions, type Question, type Level } from '../src/lib/course'
import { parseExam } from './parse'

// Answer without looking at the text or sound. Equal-length ties go to the first shown option.
// Covers the same shuffled interface, including audio-only alternatives.
export function evaluateOrder(
  level: Level,
  questions: Question[],
  strategy: 'short' | 'long' | 'first',
  samples = 1500,
) {
  const dir = strategy === 'long' ? 1 : -1
  const length = questions.map((q) =>
    q.answers.map((a) =>
      spokenOptions(q) || strategy === 'first' ? 0 : dir * Array.from(a.replace(/\s/g, '')).length,
    ),
  )
  const correct = length.map(() => 0)
  let score = 0,
    pass = 0,
    high = 0,
    low = 180
  for (let trial = 1; trial <= samples; trial++) {
    const answers = length.map((sizes, i) => {
      const best = Math.max(...sizes)
      const guess = shuffle(sizes.length, trial + i).find((k) => sizes[k] === best)!
      if (guess === 0) correct[i]++
      return guess
    })
    const result = grade(level, questions, answers)
    score += result.score
    high = Math.max(high, result.score)
    low = Math.min(low, result.score)
    if (result.passed) pass++
  }
  const sections = [...new Set(questions.map((q) => q.bank))]
  const byArea = Object.fromEntries(
    sections.map((name) => {
      const nums = questions.flatMap((q, i) => (q.bank === name ? [correct[i]] : []))
      return [name, Math.round((nums.reduce((a, b) => a + b, 0) * 1000) / (samples * nums.length)) / 10]
    }),
  )
  return { mean: +(score / samples).toFixed(2), low, high, pass, byArea }
}
if (process.argv[1].endsWith('answer-bias.ts')) {
  const path = process.argv[2] || 'content/tests'
  const folder = process.argv[3] || 'docs/evidence'
  const rows = routes.map(({ level }) => {
    const qs = parseExam(level, path)
    const long = evaluateOrder(level, qs, 'long'),
      short = evaluateOrder(level, qs, 'short'),
      first = evaluateOrder(level, qs, 'first')
    return { level, long, short, first }
  })
  mkdirSync(folder, { recursive: true })
  writeFileSync(folder + '/answer-bias.json', JSON.stringify({ seeds: 1500, rows }, null, 2) + '\n')
  console.table(
    rows.map((r) => ({
      level: r.level,
      long: r.long.mean,
      short: r.short.mean,
      first: r.first.mean,
      longPass: r.long.pass,
      shortPass: r.short.pass,
    })),
  )
}
