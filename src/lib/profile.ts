import { domainSchema, eventSchema } from './domains'
import { starterSchema } from '../starter/schema'
import { checkpointsSchema } from '../checkpoint/schema'
import { quizItem, repairAnswer, selection } from '../records/answers'
import { finaleSchema } from '../finale/schema'
import { soundSchema } from '../sound/schema'
import { bondsSchema } from '../bonds/schema'
import { regionalSchema } from '../regional/schema'
import { knowledgeSchema } from '../knowledge/schema'
import { featuresSchema } from '../edition/feature-schema'
import { editionSchema } from '../edition/schema'
import { scheduledCard, onePerTopic } from '../knowledge/schedule'
import { encounterSchema } from '../encounter/schema'
import { transferSchema } from '../pilot/schema'
import { todaySchema } from '../today/schema'
import { workshopOrigin } from './workshops'
import { z } from 'zod'
import { createEmptyCard, fsrs, type Card, type Grade } from 'ts-fsrs'
import { type Skill, skills, type Course, type Word, wordId, dayLabel } from './course'
import { kanaByGlyph } from '../data/kana'
import { stages } from './exam'
import focusExamples from '../../content/kanji-focus.json' with { type: 'json' }

// The shipped CSP disallows dynamic code. Avoid probing it during cold and offline startup.
z.config({ jitless: true })

const num = z.number().finite().min(0)
const integer = num.int().safe()
const text = z.string().max(50000)
const id = z
  .string()
  .max(300)
  .min(1)
  .refine((v) => !['__proto__', 'constructor', 'prototype'].includes(v))
const dayNum = integer.min(1).max(100)
const dictionary = <T extends z.ZodType>(item: T) => z.record(id, item)
const skill = z.enum(skills)
const memoryState = z.strictObject({
  due: z.iso.datetime(),
  stability: num,
  difficulty: num.max(10),
  elapsed_days: integer,
  scheduled_days: integer,
  reps: integer,
  lapses: integer,
  learning_steps: integer,
  state: integer.max(3),
  last_review: z.iso.datetime().optional(),
})
const flash = z.strictObject({
  id,
  kind: z.enum(['单词', '汉字', '语法', '假名', '错题', '摘抄']),
  front: text,
  back: text,
  day: dayNum,
  audio: text,
  skill,
  memory: memoryState,
})
const errorRecord = z.strictObject({
  id,
  day: dayNum,
  skill,
  prompt: text,
  given: text,
  answer: text,
  why: text,
  at: integer,
  count: integer,
  solved: z.boolean(),
  audio: text.optional(),
  options: z.array(text).optional(),
  material: text.optional(),
})
const event = z.strictObject({
  id,
  at: integer,
  day: dayNum,
  skill,
  xp: integer,
  good: z.boolean(),
  correction: z.literal(true).optional(),
  seconds: num,
  kind: z.enum(['练习', '温习', '过关', '考试', '假名']),
})
export const profileFields = z.strictObject({
  url: z.string().max(500),
  model: z.string().max(120),
  editor: z.string().max(120),
  temp: num.max(2),
  stream: z.boolean(),
})
export const envelope = z.strictObject({ iv: z.base64(), cipher: z.base64() })
const collection = z.strictObject({
  id,
  kind: z.enum(['单词', '摘抄', '语法', '笔记']),
  day: dayNum,
  front: text,
  back: text,
  tags: z.array(z.string().max(40)),
  at: integer,
  fav: z.boolean(),
  audio: text,
})
const sitting = z
  .strictObject({
    id: id.regex(/^(N[1-5]|N1[BC]|boss(7|14|21|28|35|42|49|56|63|70|77|84|91|98))$/),
    weekly: z.literal(2).optional(),
    start: integer,
    deadline: integer,
    timed: z.boolean(),
    index: integer,
    stage: integer,
    seed: integer,
    answers: z.array(z.number().int().min(-1).max(3)),
    flagged: z.array(integer),
    played: z.array(integer),
    track: z
      .string()
      .regex(/^voice\/n1[bc]?-listening-[a-f0-9]{16}\.mp3$/)
      .optional(),
    trackChanged: z.literal(true).optional(),
    seconds: z.array(num),
    break: z.boolean(),
  })
  .refine(
    (s) =>
      (s.weekly === undefined || s.id.startsWith('boss')) &&
      s.index < s.answers.length &&
      s.stage < stages(s.id).length &&
      s.seconds.length === s.answers.length &&
      s.flagged.every((n) => n < s.answers.length) &&
      s.played.every((n) => n < s.answers.length),
  )
const result = z.strictObject({
  id,
  at: integer,
  score: integer.max(180),
  passed: z.boolean(),
  right: integer,
  sitting,
})
export const stepNames = ['新知', '听力', '口语', '精读', '写作', '小测'] as const
export const profileSchema = z.strictObject({
  onboarding: z.enum(['undecided', 'zero', 'placed', 'skipped']).optional(),
  placement: z.int().min(1).max(100).optional(),
  legacyStations: z
    .array(z.int().min(1).max(100))
    .max(100)
    .refine((rows) => new Set(rows).size === rows.length)
    .optional(),
  starter: starterSchema.optional(),
  checkpoints: checkpointsSchema.optional(),
  sound: soundSchema.optional(),
  domains: domainSchema.optional(),
  regional: regionalSchema.optional(),
  bonds: bondsSchema.optional(),
  knowledge: knowledgeSchema.optional(),
  edition: editionSchema.optional(),
  features: featuresSchema.optional(),
  finale: finaleSchema.optional(),
  encounters: encounterSchema.optional(),
  transfer: transferSchema.optional(),
  today: todaySchema.optional(),
  katakana: z.boolean().optional(),
  schema: z.literal(1),
  revision: integer,
  created: integer,
  name: z.string().trim().min(1).max(24),
  day: dayNum,
  kana: id.refine((v) => kanaByGlyph.has(v)),
  steps: z.record(z.string().regex(/^([1-9]\d?|100)$/), z.array(id)),
  kanaLog: z.record(
    id.refine((v) => kanaByGlyph.has(v)),
    z.array(id),
  ),
  drafts: dictionary(text),
  mistakes: dictionary(errorRecord),
  items: dictionary(collection),
  cards: dictionary(flash),
  log: z.array(event),
  awards: dictionary(integer),
  attempts: dictionary(sitting),
  scores: z.array(result),
  settings: profileFields,
  vault: envelope.nullable(),
  furigana: z.boolean(),
  speed: num.min(0.5).max(2),
  keepAlive: z.array(z.iso.date()),
  conversations: dictionary(
    z.array(z.strictObject({ role: z.enum(['user', 'assistant']), content: text })).max(40),
  ),
  changes: eventSchema.optional(),
})
export type Settings = z.infer<typeof profileFields>
export type Profile = z.infer<typeof profileSchema>
export type Mistake = z.infer<typeof errorRecord>
export type MistakeInput = Omit<Mistake, 'count' | 'solved' | 'at'>
export type Item = z.infer<typeof collection>
export type Sitting = z.infer<typeof sitting>
export type Entry = z.infer<typeof event>
export type Flash = z.infer<typeof flash>
export type Cue = Omit<Flash, 'memory'>
export type Change = (s: Profile) => void
export type Commit = (change: Change, guardDraft?: string) => boolean
export function fresh(): Profile {
  return {
    schema: 1,
    onboarding: 'undecided',
    revision: 0,
    created: Date.now(),
    name: '旅行者',
    day: 1,
    kana: 'あ',
    steps: {},
    kanaLog: {},
    drafts: {},
    mistakes: {},
    items: {},
    cards: {},
    log: [],
    awards: {},
    attempts: {},
    scores: [],
    settings: { url: 'https://api.openai.com/v1', model: '', editor: '', temp: 0.4, stream: true },
    vault: null,
    furigana: true,
    speed: 1,
    keepAlive: [],
    conversations: {},
  }
}
export function uniqueAdd<T>(list: T[], s: T) {
  if (!list.includes(s)) list.push(s)
}
export function dayDone(p: Profile, d: number) {
  return stepNames.every((k) => p.steps[d]?.includes(k))
}
export function completed(p: Profile) {
  return Object.keys(p.steps)
    .map(Number)
    .filter((d) => dayDone(p, d))
}
export function currentXp(p: Profile) {
  return Object.values(p.awards).reduce((a, b) => a + b, 0)
}
export function dateKey(when: number | Date = Date.now()) {
  const date = new Date(when)
  return new Date(date.valueOf() - 60000 * date.getTimezoneOffset()).toISOString().slice(0, 10)
}
export function offsetDate(n: number, now = Date.now()) {
  const t = new Date(now)
  t.setDate(t.getDate() + n)
  return dateKey(t)
}
export function streak(p: Profile, now = Date.now()) {
  const attended = new Set(p.log.map((e) => dateKey(e.at)))
  let chain = 0
  for (let i = attended.has(dateKey(now)) ? 0 : -1; i >= -(attended.size + p.keepAlive.length); i--) {
    if (attended.has(offsetDate(i, now))) chain++
    else if (!p.keepAlive.includes(offsetDate(i, now))) break
  }
  const canSave = 2 + Math.floor(attended.size / 7) - p.keepAlive.length
  const gap =
    !attended.has(offsetDate(-1, now)) &&
    !p.keepAlive.includes(offsetDate(-1, now)) &&
    attended.has(offsetDate(-2, now))
  return { chain, attended, canSave, gap }
}
export function logEvent(
  s: Profile,
  key: string,
  skill: Skill,
  good: boolean,
  xp = 5,
  day = s.day,
  kind: Entry['kind'] = '练习',
  seconds = 0,
  at = Date.now(),
  attempt: 'first' | 'retry' = 'first',
) {
  const amount = good && !Object.hasOwn(s.awards, key) ? xp : 0
  if (amount) s.awards[key] = amount
  const last = s.log.at(-1)
  if (last?.id === key && last.good === good && at - last.at < 550) return
  s.log.push({
    id: key,
    skill,
    good,
    xp: amount,
    day,
    kind,
    seconds: Math.max(0, seconds),
    at,
    ...(attempt === 'retry' ? { correction: true as const } : {}),
  })
}
const engine = fsrs({ enable_fuzz: false, request_retention: 0.9 })
function serialize(c: Card): Flash['memory'] {
  return { ...c, due: c.due.toISOString(), last_review: c.last_review?.toISOString() }
}
export function enqueue(s: Profile, cue: Cue, at = Date.now()) {
  if (!s.cards[cue.id]) s.cards[cue.id] = { ...cue, memory: serialize(createEmptyCard(new Date(at))) }
}
export function recall(card: Flash, at = Date.now()) {
  return engine.get_retrievability(card.memory, new Date(at), false)
}
export function nextCard(card: Flash, rating: Grade, at = Date.now()) {
  return serialize(engine.next(card.memory, new Date(at), rating).card)
}
export function reviewCard(s: Profile, key: string, rating: Grade, seconds: number, at = Date.now()) {
  const c = s.cards[key]
  c.memory = nextCard(scheduledCard(s, c), rating, at)
  logEvent(s, 'review:' + key + ':' + dateKey(at), c.skill, rating > 1, 3, c.day, '温习', seconds, at)
}
export const due = (s: Profile, at = Date.now()) =>
  onePerTopic(
    Object.values(s.cards)
      .map((c) => scheduledCard(s, c))
      .filter((c) => Date.parse(c.memory.due) <= at)
      .sort(
        (a, b) =>
          Number(b.kind === '错题') - Number(a.kind === '错题') ||
          Number(a.memory.state === 0) - Number(b.memory.state === 0) ||
          a.memory.due.localeCompare(b.memory.due),
      ),
  )
export function wordCue(w: Word, origin: number): Cue {
  return {
    id: 'word:' + wordId(w),
    front: w.term,
    back: w.reading + ' · ' + w.zh + (w.example ? '\n' + w.example : ''),
    day: w.day || origin,
    kind: '单词',
    skill: '词汇',
    audio: wordId(w),
  }
}
export function grammarCue(d: Course): Cue {
  const g = d.grammar
  return {
    id: 'grammar:' + d.day,
    front: g.name + '　怎么接续？',
    back: g.connect + '\n' + g.meaning + '\n' + g.example + '\n' + g.zh,
    day: d.day,
    kind: '语法',
    skill: '语法',
    audio: g.example,
  }
}
export function addCourse(s: Profile, d: Course) {
  d.words.forEach((w) => enqueue(s, wordCue(w, d.day)))
  enqueue(s, grammarCue(d))
  const example = d.words.find((w) => w.term.includes(d.kanji[0]) && w.term.length > 1)
  const [word, reading] = (focusExamples as Record<number, string[]>)[d.day] ?? [
    example?.term,
    example?.reading,
  ]
  const prompt = '「' + word + '」中的 ' + d.kanji[0] + ' 怎么读？'
  enqueue(s, {
    id: 'kanji:' + d.kanji[0] + ':' + d.day,
    front: prompt,
    back: word + '（' + reading + '）\n' + d.kanji[1],
    day: d.day,
    kind: '汉字',
    skill: '词汇',
    audio: word + '・' + reading,
  })
}
export function finishStep(s: Profile, d: Course, name: (typeof stepNames)[number]) {
  const parts = (s.steps[d.day] ??= [])
  if (parts.includes(name)) return
  parts.push(name)
  s.drafts['progress:last-step'] = dateKey()
  if (name === '新知') {
    if (!d.station) addCourse(s, d)
    else {
      // Opening the core lesson cannot put unseen extension cards into today's deck.
      const terms = new Set(d.station.words)
      for (const w of d.words) if (terms.has(w.term)) enqueue(s, wordCue(w, d.day))
      enqueue(s, grammarCue(d))
    }
  }
  if (dayDone(s, d.day)) {
    addCourse(s, d)
    logEvent(s, 'day:' + d.day, '语法', true, 60, d.day, '过关')
  }
}
export function mistake(s: Profile, problem: MistakeInput, when = Date.now()) {
  const key = problem.id
  const prev = s.mistakes[key]
  if (prev && !prev.solved && prev.given === problem.given && when - prev.at < 550) return
  s.mistakes[key] = { ...problem, solved: false, at: when, count: (prev?.count ?? 0) + 1 }
  const id = 'err:' + key
  const cue: Cue = {
    id,
    kind: '错题',
    skill: problem.skill,
    day: problem.day,
    front: problem.prompt,
    back: problem.answer + '\n' + problem.why,
    audio: problem.audio || '',
  }
  enqueue(s, cue, when)
  const card = s.cards[id]
  Object.assign(card, cue)
  if (card.memory.reps > 0) {
    card.memory = nextCard(card, 1, when)
    card.memory.due = new Date(when).toISOString()
  }
}
export function fix(s: Profile, key: string, at = Date.now()) {
  const old = s.mistakes[key]
  if (!old || old.solved) return
  old.solved = true
  const card = s.cards['err:' + key]
  if (!card) return
  // A correction can follow a revealed answer. Record the original lapse once:
  // mistake() already applied Again on previously studied cards.
  if (!card.memory.reps) card.memory = nextCard(card, 1, at)
  else card.memory.due = new Date(at + 60_000).toISOString()
  logEvent(s, 'review:' + card.id + ':fix:' + dateKey(at), card.skill, false, 0, card.day, '练习', 0, at)
}
// A correction can finish an attempted quiz. Preserve old read:DAY entries
// and previously completed steps, without granting an independent reading task.
export function reconcileQuestion(s: Profile, d: Course, index: number, correct: boolean) {
  if (!correct) return
  fix(s, d.quiz[index].id)
  if (
    repairAnswer(s, quizItem(d.day, index)) &&
    d.quiz.every((_, i) => selection(s, quizItem(d.day, i)) === 0)
  )
    finishStep(s, d, '小测')
}
export function errors(s: Profile) {
  return Object.values(s.mistakes)
    .filter((e) => !e.solved)
    .sort((a, b) => b.count - a.count || b.at - a.at)
}
// Legacy readings, daily quizzes and weekly papers can share question IDs.
// Keep the original log and awards intact, including records from earlier versions.
export function questionKey(id: string) {
  return id.replace(/^retry:/, '').replace(/^(?:daily:|exam:boss\d+:)(d\d+-\d+)$/, '$1')
}
export function diagnostics(s: Profile) {
  const open = errors(s)
  return skills.map((skill) => {
    const seen = new Set<string>()
    const first: Entry[] = []
    let self = 0,
      repeated = 0
    for (const e of s.log) {
      if (e.skill !== skill || e.kind === '过关') continue
      if (e.kind === '温习' || /^(?:retry:)?(?:output|talk|shadow|core|free):/.test(e.id)) {
        self++
        continue
      }
      if (e.id.startsWith('review:')) continue
      const key = questionKey(e.id)
      // A retry can be the only surviving evidence of a prior attempt. Never
      // turn it (or a later repeat) into a guessed first result.
      if (e.correction || e.id.startsWith('retry:') || seen.has(key)) repeated++
      else first.push(e)
      seen.add(key)
    }
    const history = first.slice(-40)
    const total = history.length,
      right = history.filter((e) => e.good).length
    const measured = history.filter((e) => e.seconds > 0.1)
    const seconds = measured.reduce((n, e) => n + e.seconds, 0) / Math.max(1, measured.length)
    const recent = open.filter((e) => e.skill === skill)
    return {
      skill,
      total,
      right,
      self,
      repeated,
      timed: measured.length,
      accuracy: total ? Math.round((100 * right) / total) : 0,
      seconds,
      open: recent.length,
      focus: recent[0],
      strain:
        recent.reduce((n, e) => n + Math.min(5, e.count), 0) * 3 +
        ((total - right) / Math.max(1, total)) * 5 +
        Math.min(2, seconds / 60),
    }
  })
}
export function plan(s: Profile) {
  const weak = diagnostics(s).sort((a, b) => b.strain - a.strain)[0]
  const day = weak.focus?.day || s.day
  const hard = weak.open >= 3 || (weak.total > 3 && weak.accuracy < 65)
  const strong = weak.timed >= 5 && weak.accuracy >= 90 && !weak.open && weak.seconds < 30
  const load = hard ? 5 : strong ? 15 : 10
  const origin = workshopOrigin(weak.focus?.id || '')
  const available = Math.min(
    load,
    Object.keys(s.cards).filter((id) => !origin || workshopOrigin(id)?.kind === origin.kind).length,
  )
  return {
    weak,
    day,
    hard,
    strong,
    load,
    advice: origin
      ? `先订正${origin.label}里的「${origin.term}」。${available > 1 ? '本项可复习 ' + available + ' 张卡。' : '听完范读，再试着脱离提示回忆。'}`
      : weak.focus
        ? `先重做 ${dayLabel(day)} 的${weak.skill}错题。${available > 1 ? '可先练 ' + available + ' 张卡。' : ''}该题已错 ${weak.focus.count} 次。`
        : strong
          ? '最近作答又快又准。试着关掉注音，用日语复述当天的文章。'
          : '从一段范读开始。听两遍，再用自己的话复述，最后对照原文。',
  }
}
