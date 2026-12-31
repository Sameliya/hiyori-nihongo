export type Level = 'N5' | 'N4' | 'N3' | 'N2' | 'N1'
export const routes = [
  {
    level: 'N5',
    zone: '九州',
    name: '初见',
    start: 1,
    end: 15,
    study: '基础与日常交流',
    minutes: [20, 40, 30],
    pass: 80,
  },
  {
    level: 'N4',
    zone: '关西',
    name: '漫游',
    start: 16,
    end: 35,
    study: '生活与人际关系',
    minutes: [25, 55, 35],
    pass: 90,
  },
  {
    level: 'N3',
    zone: '中部',
    name: '山行',
    start: 36,
    end: 60,
    study: '实用读写与转述',
    minutes: [30, 70, 40],
    pass: 95,
  },
  {
    level: 'N2',
    zone: '关东',
    name: '见闻',
    start: 61,
    end: 85,
    study: '职场与观点表达',
    minutes: [105, 50],
    pass: 90,
  },
  {
    level: 'N1',
    zone: '东京',
    name: '登顶',
    start: 86,
    end: 100,
    study: '学术与评论精读',
    minutes: [110, 55],
    pass: 100,
  },
] as const
export type Region = (typeof routes)[number]
export const region = (day: number) => routes.find((r) => r.start <= day && r.end >= day) ?? routes[0]
export const stationNumber = (day: number) => (day === 0 ? '0' : String(day).padStart(2, '0'))
export const dayLabel = (day: number) => '第 ' + stationNumber(day) + ' 站'
export const stationRange = (start: number, end: number) =>
  '第 ' + stationNumber(start) + '–' + stationNumber(end) + ' 站'
export type Word = {
  term: string
  reading: string
  zh: string
  pos: string
  example: string
  day: number
  accent?: number
  ref?: boolean
  /** Headword in the locally written teaching lexicon, not a Wiktionary gloss. */
  edited?: boolean
  supplement?: boolean
}
export type Grammar = {
  name: string
  tag: string
  connect: string
  meaning: string
  example: string
  zh: string
  contrast: string
  keys: string[]
}
export const skills = ['听力', '口语', '阅读', '写作', '词汇', '语法'] as const
export type Skill = (typeof skills)[number]
export type Bank = '词汇' | '语法' | '阅读' | '听力'
export type Question = {
  id: string
  bank: Bank
  type: string
  instruction: string
  material: string
  prompt: string
  answers: string[]
  why: string
  day?: number
}
export type Criterion = { title: string; signals: string[] }
export type ExerciseCriteria = {
  speech: Criterion[]
  writing: Criterion[]
  contrast: [string, string, string]
}
export type ReadingClue = { day: number; prompt: string; choices: string[]; correct: number; why: string }
export type Course = {
  station?: import('../../content/station/types').StationPlan
  trip?: import('../../content/journey/types').Trip
  echoes?: import('../../content/journey/types').Trip['echoes']
  syntax?: import('./syntax').SentencePlan
  paragraphs?: number[]
  day: number
  title: string
  goal: string
  warm: string
  recall: string
  words: Word[]
  kanji: string[]
  grammar: Grammar
  japanese: string
  clue: ReadingClue
  zh: string
  parts: { tag: string; text: string; note: string }[]
  listen: { jp: string; zh: string }[]
  speak: string[]
  translation: string[]
  essay: string[]
  quiz: Question[]
  culture: string[]
  criteria: ExerciseCriteria
}
export const weekPin = (day: number) => 'week-' + String(day).padStart(2, '0')
export const bossDays = Array.from({ length: 14 }, (_, i) => (i + 1) * 7)
export const wordId = (w: Word) => w.term + '・' + w.reading
export type PinNote = {
  day: number
  intro: string
  cue: string
  jp: string
  reading: string
  zh: string
  focus: string
  grammar: string
  help: Pick<Grammar, 'meaning' | 'example' | 'zh'>
}
export type WeekBank = Record<
  string,
  { title: string; postscript: PinNote; questions: Question[]; previous: Question[] }
>
export type Library = { courses: Course[]; papers: Record<Level, Question[]>; weekly?: WeekBank }
// The original weekly tests drew odd-numbered questions from each daily
// quiz. Retain their vocabulary selection and historical IDs for old saves.
export function bossPaper(d: number, courses: Course[]): Question[] {
  const week = courses.slice(d - 7, d)
  return week.flatMap((lesson, i) => {
    const q = lesson.quiz[i % 3]
    const w = lesson.words[(d + i * 3) % lesson.words.length]
    const a = [
      ...new Set([w.reading, ...lesson.words.filter((x) => x.term !== w.term).map((x) => x.reading)]),
    ].slice(0, 4)
    return [
      q,
      {
        day: lesson.day,
        id: 'w' + lesson.day,
        bank: '词汇' as const,
        type: '认读',
        instruction: '选出与表记和词义对应的读音。',
        material: '',
        prompt: w.term + ' · ' + w.zh,
        answers: a,
        why: w.term + '（' + w.reading + '）指“' + w.zh + '”。在今天的场景中可以这样用。' + w.example,
      },
    ]
  })
}
export let lessons: Course[] = []
export let exams: Record<Level, Question[]> = {} as Record<Level, Question[]>
export const choiceCounts: Record<string, number[]> = Object.create(null)
const loadedPapers = new Map<string, Question[]>()
export function putPaper(id: string, qs: Question[]) {
  loadedPapers.set(id, qs)
  if (/^N[1-5]$/.test(id)) exams[id as Level] = qs
}
export function putWords(list: Word[]) {
  words = list
}
export let words: Word[] = []
export function useLibrary(data: Library) {
  lessons = data.courses
  loadedPapers.clear()
  for (const [id, edition] of Object.entries(data.weekly ?? {})) {
    putPaper(id, edition.questions)
    putPaper('legacy/' + id, edition.previous)
  }
  exams = data.papers
  words = Array.from(
    new Map(
      lessons
        .flatMap((l) => l.words)
        .reverse()
        .map((w) => [wordId(w), w]),
    ).values(),
  ).reverse()
}
export const course = (day: number) => lessons[day - 1] || lessons[0]
export const questionPool = (id: string, prior = false) =>
  loadedPapers.get(prior ? 'legacy/' + id : id) ??
  (id.startsWith('boss') ? bossPaper(+id.slice(4), lessons) : exams[id as Level])
export const spokenOptions = (q: Question) =>
  q.bank === '听力' && ['概要理解', '即时应答', '发话表达'].includes(q.type)
