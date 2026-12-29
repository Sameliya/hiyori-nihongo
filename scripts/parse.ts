import fs from 'node:fs'
import { weeks } from './weekly'
import {
  routes,
  type Level,
  type Course,
  type Question,
  type Bank,
  type ExerciseCriteria,
  type ReadingClue,
} from '../src/lib/course'
const lines = (p: string) =>
  fs
    .readFileSync(p, 'utf8')
    .trim()
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s.split('|').map((s) => s.trim()))
function check(spec: string[][], counts: number[], source: string) {
  if (!spec.length || spec.some((line) => !counts.includes(line.length) || line.some((s) => !s)))
    throw Error(
      source +
        ' · ' +
        JSON.stringify(spec.find((l) => !counts.includes(l.length) || l.some((s) => !s)) || spec),
    )
}
function criteriaForLessons() {
  const table = new Map<number, ExerciseCriteria>()
  function targets(row: string[]) {
    check([row], [7], '主动输出检查点')
    return [1, 3, 5].map((i) => ({ title: row[i], signals: row[i + 1].split('/').map((t) => t.trim()) }))
  }
  for (const f of fs.readdirSync('content/criteria').filter((name) => name.endsWith('.txt'))) {
    const rows = lines('content/criteria/' + f)
    for (let i = 0; i < rows.length; i += 4) {
      const [d, p, e, g] = rows.slice(i, i + 4)
      if (!g || [d, p, e, g].map((r) => r[0]).join('') !== 'DPEG' || table.has(Number(d[1])))
        throw Error(f + ' · ' + i)
      check([g], [4], f + ' ' + i)
      table.set(+d[1], {
        speech: targets(p),
        writing: targets(e),
        contrast: [
          g[1],
          g[2],
          g[3].replace(/第一句|前一句|前句/g, '目标句').replace(/第二句|后一句|后句/g, '对照句'),
        ],
      })
    }
  }
  return table
}
function readingClues() {
  const dir = 'content/close-reading/'
  const values = fs
    .readdirSync(dir)
    .filter((f) => /^\d+-\d+\.json$/.test(f))
    .sort()
    .flatMap((f) => JSON.parse(fs.readFileSync(dir + f, 'utf8')) as ReadingClue[])
  if (values.length !== 100 || values.some((v, i) => v.day !== i + 1))
    throw Error('精读夹句缺课或课号重复')
  return values
}
export function parseCourses(path: string, criteria = criteriaForLessons(), clues = readingClues()) {
  const rows = lines(path)
  const starts = rows.flatMap((l, i) => (l[0] === 'D' ? [i] : []))
  if (!starts.length || starts[0] !== 0) throw Error(path)
  return starts.map((start, i): Course => {
    const section = rows.slice(start, starts[i + 1])
    if (!/^DW+KGRS+L+PTEQQQC$/.test(section.map((l) => l[0]).join('')))
      throw Error(path + ' · 课文结构 ' + section[0].join('|'))
    const all = (k: string, n: number) => {
      const items = section.filter((x) => x[0] === k).map((x) => x.slice(1))
      check(items, [n], path + ' · ' + section[0][1] + k)
      return items
    }
    const [d, title, goal, warm, recall] = all('D', 5)[0]
    const day = +d
    const [name, tag, connect, meaning, example, zh, contrast, match] = all('G', 8)[0]
    const [japanese, cn] = all('R', 2)[0]
    const clue = clues[day - 1]
    if (
      !clue?.prompt.trim() ||
      clue.choices.length !== 4 ||
      ![0, 1, 2, 3].includes(clue.correct) ||
      clue.why.length < 25
    )
      throw Error('精读格式有误 · 第 ' + day + ' 课')
    let end = 0
    for (const phrase of clue.choices) {
      const start = japanese.indexOf(phrase)
      if (!phrase.trim() || start < end || japanese.lastIndexOf(phrase) !== start)
        throw Error('精读选段不唯一、重叠或不在原文 · 第 ' + day + ' 课 · ' + phrase)
      end = start + phrase.length
    }
    const listen = all('L', 2).map(([jp, zh]) => ({ jp, zh }))
    const banks: Bank[] = ['阅读', '语法', '听力']
    const checks = criteria.get(day)
    if (!checks) throw Error('缺失输出检查点，Day ' + day)
    return {
      day,
      title,
      goal,
      warm,
      recall,
      criteria: checks,
      words: all('W', 5).map(([term, reading, zh, pos, example]) => ({
        term,
        reading,
        zh,
        pos,
        example,
        day,
      })),
      kanji: all('K', 2)[0],
      grammar: { name, tag, connect, meaning, example, zh, contrast, keys: match.split('/') },
      japanese,
      clue,
      zh: cn,
      parts: all('S', 3).map(([tag, text, note]) => ({ tag, text, note })),
      listen,
      speak: all('P', 2)[0],
      translation: all('T', 3)[0],
      essay: all('E', 3)[0],
      culture: all('C', 2)[0],
      quiz: all('Q', 6).map(([prompt, a, b, c, e, why], j) => ({
        id: 'd' + day + '-' + j,
        day,
        bank: banks[j],
        type: banks[j] + '理解',
        instruction: '选出最合适的一项。',
        material: j === 0 ? japanese : j === 2 ? listen.map((x) => x.jp).join('\n') : '',
        prompt,
        answers: [a, b, c, e],
        why,
      })),
    }
  })
}
export function parseExam(
  level: Level | 'language' | 'reading' | 'listening',
  folder = 'content/tests',
): Question[] {
  const file = folder + '/' + level + '.txt'
  const paper: Question[] = []
  let bank: Bank | undefined,
    type = '',
    instruction = '',
    material = '',
    prev = ''
  for (const [k, ...values] of lines(file)) {
    const label = level + ' ' + k + ' ' + paper.length
    if (k === 'B') {
      if (prev === 'M' || prev === 'B') throw Error(label)
      check([values], [3], label)
      bank = values[0] as Bank
      type = values[1]
      instruction = values[2]
      material = ''
    } else if (k === 'M') {
      check([values], [1], label)
      if (!bank || prev === 'M') throw Error(label)
      material = values[0].replaceAll('¶', '\n')
    } else if (k === 'Q' && bank) {
      check([values], bank === '听力' ? [5, 6] : [6], label)
      const [prompt, ...rest] = values,
        why = rest.pop()!
      paper.push({
        id: level + '-' + (paper.length + 1),
        bank,
        type,
        instruction,
        material,
        prompt,
        answers: rest,
        why,
      })
    } else throw Error(label)
    prev = k
  }
  if (prev !== 'Q') throw Error(level + ' incomplete')
  return paper
}
export function readSources() {
  const criteria = criteriaForLessons()
  const clues = readingClues()
  const courses = fs
    .readdirSync('content/courses')
    .filter((p) => /^\d.*\.txt$/.test(p))
    .sort()
    .flatMap((p) => parseCourses('content/courses/' + p, criteria, clues))
    .sort((a, b) => a.day - b.day)
  const papers = Object.fromEntries(
    routes
      .map((r) => r.level)
      .filter((l) => fs.existsSync('content/tests/' + l + '.txt'))
      .map((l) => [l, parseExam(l)]),
  ) as Record<Level, Question[]>
  return { courses, papers, weekly: weeks(courses) }
}
