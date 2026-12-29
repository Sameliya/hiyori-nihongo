// Stage authored material only. No credential lookup, network or device access.
// The CLI writes JSON to stdout so that manuscripts never enter the PWA shell.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { bossDays, wordId, type Course } from '../src/lib/course'
import { chapters, chapterFor } from '../src/story/chapters'
import { chapterLines, vocabularyLines, type Role, type Tape } from './vertex-plan'
import { examLines } from './vertex-exams'
import { weekSource, weeklyAudioKey } from './weekly'
import { chapterCast, dayCast, weeklyCast } from './voice-rollout-cast'
import { coverage, missingLines, type RolloutSettings } from './voice-rollout-status'

type Line = Tape['parts'][number]
type Usage = { day: number; group: string }
export type Reference = { owner: string; tape: Tape; uses: Usage[] }
export type ChapterPlan = {
  chapter: number
  id: string
  title: string
  place: string
  start: number
  end: number
  tapes: Tape[]
  required: Reference[]
  dependencies: { owner: string; key: string }[]
}

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
const baseline = 'baseline'
const dialoguePause = 430
const sentencePause = 230
const narration = (text: string, role: Role, pause = 0, spoken?: string): Line => ({
  role,
  text,
  pause,
  ...(spoken && spoken !== text ? { spoken } : {}),
})

// Keep substitutions local to the relevant group. In particular 十分 can be
// ten minutes in a laundry room and "adequately" in the theatre recording.
const pronunciation: Record<string, Record<string, string>> = {
  'duty:naha:call': { 'ずつ……あ': 'ずつ、あ' },
  'duty:naha:later': { 美紀です: 'みきです', 二枚ずつ箱に: '二枚ずつ、箱に' },
  'duty:kobe:call': { 外で録ると: '外でとると' },
  'duty:nara:call': { 横を向いてる: '横をむいてる' },
  'duty:kurashiki:later': { 夏江です: 'なつえです' },
  'duty:aizome:call': { 千穂です: 'ちほです' },
  'duty:otaru:call': { 修平です: 'しゅうへいです' },
  'duty:gunma:call': { 春江です: 'はるえです' },
  'duty:theatre:call': {
    初めての方: '初めてのかた',
    札の方: 'ふだのかた',
    十分聞こえる: 'じゅうぶん聞こえる',
    回した方: 'まわしたかた',
  },
  'duty:theatre:later': { 照明の方: '照明のかた' },
  'letter:kobe': { タワーの下: 'タワーのした' },
  'letter:aizome': { この札: 'このふだ' },
  'letter:hida': { 宿の分: '宿のぶん' },
  'letter:gokayama': { 店の方: '店のかた', 話していた方: '話していたかた' },
  'letter:aomori': { しか入れません: 'しかはいれません' },
  'letter:otaru': { 係の方: '係のかた' },
  'letter:theatre': { 席の方: '席のかた' },
  'letter:tokyo': { あの方: 'あのかた', その方: 'そのかた', 何でしょう: 'なんでしょう' },
  'weekly:41': { 表に: 'おもてに' },
  'weekly:55': { 箱は空だ: '箱はからだ', 穴が開いてる: '穴があいてる' },
  'weekly:62': { 翌朝の方が: '翌朝のかたが' },
  'weekly:80': { この角から: 'このかどから', 灯りが: 'あかりが' },
  'weekly:87': { 最後の一行: '最後のいちぎょう' },
}
const coursePronunciation: Record<number, Record<string, string>> = {
  12: { 番号札: 'ばんごうふだ', 一列: 'いちれつ' },
  14: { 触らない: 'さわらない' },
  15: { 博多駅: 'はかたえき' },
  35: { 五分: 'ごふん' },
  49: { 五分前: 'ごふん前', 十分は待つ: 'じゅっぷんは待つ' },
  76: { 五分間: 'ごふんかん', 五分止めたら: 'ごふん止めたら' },
  87: { 七分: 'ななふん' },
  95: { 十一秒: 'じゅういちびょう' },
  100: { 博多の宿: 'はかたの宿' },
}
function pronounce(parts: Line[], substitutions: Record<string, string> = {}, scope?: string) {
  const edits = Object.entries(substitutions)
  const used = new Set<string>()
  for (const part of parts) {
    let spoken = part.text.replaceAll('１０分', 'じゅっぷん')
    for (const [written, kana] of edits) {
      if (!spoken.includes(written)) continue
      used.add(written)
      spoken = spoken.replaceAll(written, kana)
    }
    if (spoken !== part.text) part.spoken = spoken
  }
  if (scope) assert.equal(used.size, edits.length, 'Stale pronunciation ' + scope)
  return parts
}

// Prefer complete sentences and never split a quoted exchange in the middle.
// A long sentence remains intact. Every source character is retained.
function passage(text: string, role: Role): Line[] {
  const out: string[] = []
  let quoted = 0,
    paragraph = '',
    sentence = ''
  for (const character of text) {
    sentence += character
    if ('「『（'.includes(character)) quoted++
    if ('」』）'.includes(character)) quoted--
    if (!quoted && '。！？'.includes(character)) {
      if (paragraph && paragraph.length + sentence.length > 165) {
        out.push(paragraph)
        paragraph = ''
      }
      paragraph += sentence
      sentence = ''
    }
  }
  if (paragraph || sentence) out.push(paragraph + sentence)
  return out.map((s, i) => narration(s, role, i === out.length - 1 ? 0 : sentencePause))
}
function reading(day: number, text: string, role: Role) {
  // Two separate reviews of the same play, and two documents on a proposal.
  // Keep the labels audible and give each author a distinct voice.
  const changes: [string, Role][] =
    day === 91
      ? [
          ['甲。', 'rin'],
          ['乙。', 'young'],
        ]
      : day === 99
        ? [['資料二。', 'guide']]
        : []
  const parts: Line[] = []
  let cursor = 0
  for (const [marker, next] of changes) {
    const at = text.indexOf(marker, cursor)
    assert(at > cursor, 'Missing reading boundary on day ' + day)
    parts.push(...passage(text.slice(cursor, at), role))
    parts.at(-1)!.pause = dialoguePause
    cursor = at
    role = next
  }
  parts.push(...passage(text.slice(cursor), role))
  assert.equal(parts.map((p) => p.text).join(''), text)
  return parts
}
function message(lines: string[], cast: readonly Role[], key: string, pause: number) {
  assert(lines.length && cast.length === (lines.length === 1 ? 1 : 2), key)
  assert.equal(new Set(cast).size, cast.length, key)
  const parts = lines.flatMap((text, i) => {
    const turn = passage(text, cast[i % cast.length])
    if (i < lines.length - 1) turn.at(-1)!.pause = pause
    return turn
  })
  assert.equal(parts.map((p) => p.text).join(''), lines.join(''), key)
  return pronounce(parts, pronunciation[key], key)
}
function lessonTapes(c: Course): Tape[] {
  const day = c.day,
    cast = dayCast[day]
  assert(cast && cast[0] !== cast[1] && c.listen.length >= 2, 'Check cast on day ' + day)
  const out: Tape[] = []
  function add(key: string, group: string, role: Role) {
    const parts = group === 'reading' ? reading(day, key, role) : [narration(key, role)]
    out.push({ key, day, group, parts: pronounce(parts, coursePronunciation[day]) })
  }
  c.listen.forEach((l, i) => add(l.jp, 'conversation', cast[i % 2]))
  add(c.japanese, 'reading', cast[2])
  add(c.speak[1], 'speech', cast[3])
  add(c.grammar.example, 'grammar', cast[3])
  add(c.translation[1], 'translation', cast[2])
  for (const w of c.words) {
    assert(w.term && /^[ぁ-ゖー]+$/u.test(w.reading) && w.example, 'Invalid word on day ' + day)
    out.push({ key: wordId(w), day, group: 'word', parts: [narration(w.term, 'guide', 0, w.reading)] })
    add(w.example, 'example', cast[3])
  }
  return out
}

// The baseline is the authored 1,082-key inventory, never a list inferred
// from today's pack. A newly recorded chapter therefore keeps the same plan.
function originalInventory() {
  const known = new Map<string, Tape>()
  for (const tape of [...chapterLines(), ...examLines(), ...vocabularyLines()]) {
    assert(!known.has(tape.key), tape.key)
    known.set(tape.key, tape)
  }
  // Trials have a private key namespace, never referenced by the course.
  const trials = Object.keys(read('public/trial-voice/texts.json'))
  assert.equal(known.size + trials.length, 1082, 'Review baseline inventory before changing the rollout')
  assert(trials.length === 36 && trials.every((id) => id.startsWith('trial:') && !known.has(id)))
  return known
}

export function rolloutPlan(): ChapterPlan[] {
  const courses: Course[] = read('public/library.json').courses
  const duty = read('public/duty-voice/texts.json')
  const weekly = read('public/weekly-voice/texts.json')
  const existing = originalInventory()
  const catalog = new Map<string, { owner: string; tape: Tape }>()
  for (const [key, tape] of existing) catalog.set(key, { owner: baseline, tape })
  const plans: ChapterPlan[] = []
  let next = 12
  for (const [i, ch] of chapters.entries()) {
    if (i < 2) continue
    assert.equal(ch.start, next, ch.id)
    next = ch.end + 1
    const cast = chapterCast[ch.id]
    assert(cast, ch.id)
    const tapes: Tape[] = [],
      required = new Map<string, Reference>()
    function add(tape: Tape, usage: Usage = { day: tape.day, group: tape.group }) {
      assert(
        tape.key.trim() &&
          !tape.key.startsWith('trial:') &&
          tape.parts.length &&
          tape.parts.every((l) => l.text.trim()),
        'Empty or reserved key in ' + ch.id,
      )
      if (!catalog.has(tape.key)) {
        tapes.push(tape)
        catalog.set(tape.key, { owner: ch.id, tape })
      }
      const original = catalog.get(tape.key)!
      if (!required.has(tape.key)) required.set(tape.key, { ...original, uses: [] })
      required.get(tape.key)!.uses.push(usage)
    }
    for (let d = ch.start; d <= ch.end; d++) {
      const c = courses[d - 1]
      assert.equal(c.day, d)
      lessonTapes(c).forEach((tape) => add(tape))
    }
    const scope = 'letter:' + ch.id
    add({
      key: ch.letter,
      day: ch.start,
      group: 'letter',
      parts: pronounce(passage(ch.letter, cast.letter), pronunciation[scope], scope),
    })
    const assignment = read('content/duty/' + ch.id + '.json')
    assert(assignment.id === ch.id && assignment.day >= ch.start && assignment.day <= ch.end, ch.id)
    for (const kind of ['call', 'later'] as const) {
      const key = 'duty:' + ch.id + ':' + kind
      assert.deepEqual(assignment[kind].script, duty[key], key)
      add({
        key,
        day: assignment.day,
        group: 'duty',
        parts: message(duty[key], kind === 'call' ? cast.call : [cast.later], key, dialoguePause),
      })
    }
    for (const end of bossDays) {
      if (end < ch.start || end - 6 > ch.end) continue
      const sheet = weekSource(end)
      const questions = sheet.items.filter((x) => x.bank === '听力')
      assert.equal(questions.length, 2)
      for (const q of questions) {
        const day = q.day,
          key = weeklyAudioKey(day)
        assert.deepEqual(q.material, weekly[key], key)
        if (chapterFor(day) === ch) {
          const tape = existing.get(key) ?? {
            key,
            day,
            group: 'weekly',
            parts: message(q.material, weeklyCast[day], key, 470),
          }
          add(tape)
        } else if (chapterFor(end) === ch) {
          // A single paper can span several chapters. Its host still needs
          // all earlier recordings, but the studio must not synthesize twice.
          const earlier = catalog.get(key)
          assert(earlier, 'Missing prerequisite ' + key)
          add(earlier.tape, { day: end, group: 'weekly' })
        }
      }
    }
    const dependencies = [...required.values()]
      .filter((r) => r.owner !== ch.id)
      .map((r) => ({ owner: r.owner, key: r.tape.key }))
    plans.push({
      chapter: i + 1,
      id: ch.id,
      title: ch.title,
      place: ch.place,
      start: ch.start,
      end: ch.end,
      tapes,
      required: [...required.values()],
      dependencies,
    })
  }
  assert.equal(next, 101)
  assert.equal(plans.length, 15)
  return plans
}

export function selectChapters(plans: ChapterPlan[], chapter: string | number = 'all') {
  if (chapter === 'all') return plans
  const parts = String(chapter).split(',')
  const ids = new Set<string>()
  for (const key of parts) {
    const match = plans.find(
      (p) => p.id === key || (p.chapter === Number(key) && /^0?[1-9]$|^1[0-7]$/u.test(key)),
    )
    if (!match) throw Error('Expected a chapter id or number from 3 to 17: ' + key)
    ids.add(match.id)
  }
  return plans.filter((p) => ids.has(p.id))
}
export function rolloutLines(chapter: string | number = 'all'): Tape[] {
  return selectChapters(rolloutPlan(), chapter).flatMap((p) => p.tapes)
}

export function rolloutReport(options: RolloutSettings = {}) {
  return coverage(selectChapters(rolloutPlan(), options.chapter), options)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      root: { type: 'string' },
      chapter: { type: 'string' },
      report: { type: 'boolean' },
      details: { type: 'boolean' },
      evidence: { type: 'string' },
      source: { type: 'string' },
      commercial: { type: 'boolean' },
      missing: { type: 'boolean' },
    },
  })
  if (values.missing) {
    if (values.commercial || values.evidence || values.report || values.details)
      throw Error('--missing emits a plan and cannot be used with review options')
    console.log(
      JSON.stringify(
        missingLines(selectChapters(rolloutPlan(), values.chapter), {
          source: values.source,
          root: values.root,
        }),
      ),
    )
  } else if (
    values.chapter &&
    !(values.report || values.commercial || values.details || values.evidence)
  ) {
    if (values.source || values.root) throw Error('Use --missing or --report with --source or --root')
    console.log(JSON.stringify(rolloutLines(values.chapter)))
  } else {
    const report = await rolloutReport({
      chapter: values.chapter,
      source: values.source,
      root: values.root,
      details: values.details,
      evidence: values.evidence ? read(values.evidence) : undefined,
    })
    console.log(JSON.stringify(report, null, 2))
    if (values.commercial && report.commercial !== 'open') process.exitCode = 1
  }
}
