import { toHiragana, toRomaji, isRomaji } from 'wanakana'
import { type Course, type Word, words, wordId } from './course'
import lexiconMeta from '../data/lexicon-meta.json' with { type: 'json' }

export type Segment = [string, string?, string?]
let ruby: Record<string, Segment[]> = {}
export function useRuby(data: Record<string, Segment[]>) {
  Object.assign(ruby, data)
}
export const segments = (t: string): Segment[] => (Object.hasOwn(ruby, t) ? ruby[t] : [[t]])
export const kanaOf = (text: string) =>
  segments(text)
    .map(([s, r]) => r || s)
    .join('')
export function gapFor(text: string, d: Course) {
  const items = segments(text)
  const options = items
    .map(([s, r, lemma], i) => {
      const jp = /[一-龯々ぁ-んァ-ヺ]/.test(s)
      const featured = d.words.find((w) => w.term === s || w.term === lemma)
      const size = mora(r || s).length
      const score = jp ? (featured ? 12 : 0) + Math.min(6, size) + (s.length > 1 ? 2 : 0) : -1
      return { answer: s, reading: r || s, score, i }
    })
    .sort((a, b) => b.score - a.score)
  const best = options[0]
  const prompt = items
    .map(([t], i) => (i === best.i ? '＿'.repeat(Math.max(2, mora(best.reading).length)) : t))
    .join('')
  return { ...best, prompt }
}
export function normalize(text: string) {
  return text
    .normalize('NFKC')
    .replace(/[\p{P}\p{Z}\s]/gu, '')
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
}
export const romaji = (s: string) => toRomaji(s)
export function mora(r: string) {
  return r.match(/.[ゃゅょぁぃぅぇぉゎ]?/gu) || []
}
export function high(index: number, accent: number) {
  return accent === 1 ? index === 0 : index > 0 && (accent === 0 || index < accent)
}

type ShortEntry = [string, string, string, string, string, number | null]
let supplemental: Word[] = [],
  contextWords: Word[] = []
const byToken = new Map<string, Word[]>()
const byId = new Map<string, Word>()
// scripts/dictionary.py publishes the frequency-ranked, locally authored partition
// first. Keep the remaining CC BY-SA entries identifiable in six-column exports.
const teachingSize = lexiconMeta.core + lexiconMeta.usage
const ranks = new Map<string, number>()
const teaching = new Map<string, Word>()
const readings = new Map<string, { read: string; roman: string }>()
export function useDictionary(list: ShortEntry[], context: Word[] = []) {
  contextWords = context
  supplemental = list.map(([term, reading, zh, pos, example, a], index) => ({
    term,
    reading,
    zh,
    pos,
    example,
    accent: a ?? undefined,
    day: 0,
    ref: true,
    edited: index < teachingSize,
  }))
  byToken.clear()
  byId.clear()
  ranks.clear()
  teaching.clear()
  readings.clear()
  for (const [i, w] of supplemental.entries()) {
    const id = wordId(w)
    ranks.set(id, i)
    if (w.edited) teaching.set(id, w)
  }
  for (const w of [...words, ...contextWords, ...supplemental]) {
    const id = wordId(w)
    if (byId.has(id)) continue
    byId.set(id, w)
    const val = byToken.get(w.term)
    if (val) val.push(w)
    else byToken.set(w.term, [w])
  }
  for (const w of [...words, ...contextWords, ...teaching.values()]) indexFor(w)
}
function indexFor(w: Word) {
  const id = wordId(w)
  if (!readings.has(id)) {
    const read = normalize(w.reading)
    readings.set(id, { read, roman: romaji(read) })
  }
  return readings.get(id)!
}
export const lookup = (id: string) => byId.get(id)
export function matchSegment([s, r, lemma]: Segment, day?: Course) {
  const prior = day?.words.find((w) => w.term === s && (!r || w.reading === r))
  if (prior) return prior
  for (const term of lemma && lemma !== s ? [lemma, s] : [s]) {
    if (!term) continue
    const choices = byToken.get(term)
    if (choices) {
      const match =
        choices.find((w) => !w.ref && (!r || w.reading === r || term === lemma)) ||
        choices.find((w) => !r || w.reading === r)
      if (match) return match
    }
  }
  return day?.words.find((w) => w.term === lemma)
}
export function searchWords(input: string, day?: Course, source = '') {
  const raw = input.normalize('NFKC').trim().toLowerCase().slice(0, 100)
  if (!raw) return day?.words ?? words.slice(0, 12)
  const term = normalize(raw)
  const latin = isRomaji(raw) && /[a-z]/.test(raw)
  const kanaQuery = /^[ぁ-ゖァ-ヺー]+$/u.test(raw)
  const letter = raw.replace(/[\s'’\-]/g, '')
  const romanKana = latin ? toHiragana(letter) : ''
  const reading = segments(source).find((t) => t[0] === raw)?.[1]
  // Dragging a conjugated word should resolve the same entry as tapping it.
  // A selection can include a contiguous ending (e.g. 書き直し + た).
  const inflection = segments(source).find(
    ([s, , base]) =>
      base &&
      (s === raw ||
        (raw.startsWith(s) &&
          source.includes(raw) &&
          /^(?:て|で|た|だ|ます|ました|ません|なかった|ない|ながら|たい|ている|ていた|てます|ていました)$/.test(
            raw.slice(s.length),
          ))),
  )
  const base = inflection && matchSegment(inflection, day)
  const seen = new Set<string>(),
    result: { word: Word; score: number; rank: number }[] = []
  if (base) {
    result.push({ word: base, score: -2, rank: -1 })
    seen.add(wordId(base))
  }
  function check(w: Word) {
    const id = wordId(w)
    if (seen.has(id)) return
    // A contextual note may describe only its original passage. Outside that
    // passage, return the independent definition and short, verified example.
    if (w.supplement && !source) w = teaching.get(id) ?? w
    const key = w.term.toLowerCase()
    let score =
      key === raw
        ? kanaQuery && w.ref && !w.edited
          ? 2
          : 0
        : w.reading === term
          ? 1
          : key.startsWith(raw) || w.zh === raw
            ? 3
            : w.reading.startsWith(term) || w.zh.startsWith(raw)
              ? 4
              : key.includes(raw) || w.zh.includes(raw) || w.reading.includes(term)
                ? 6
                : 99
    if (latin) {
      const roman = readings.get(id)?.roman
      if (
        roman ||
        !w.ref ||
        w.reading.startsWith(romanKana.slice(0, Math.max(1, romanKana.length - 1))) ||
        w.reading === romanKana
      ) {
        const entry = indexFor(w)
        const noLong = (s: string) =>
          s.replaceAll('ou', 'o').replaceAll('oo', 'o').replaceAll('uu', 'u').replaceAll('aa', 'a')
        score = Math.min(
          score,
          letter === entry.roman || romanKana === entry.read
            ? 1
            : letter === noLong(entry.roman)
              ? 2
              : entry.roman.startsWith(letter)
                ? 4
                : entry.roman.includes(letter)
                  ? 7
                  : 99,
        )
      }
    }
    if (score < 90) {
      result.push({
        word: w,
        rank: ranks.get(id) ?? Number.MAX_SAFE_INTEGER,
        score:
          score +
          (w.ref && !w.edited ? 0.3 : 0) -
          (source && w.day === day?.day ? 0.2 : 0) -
          (reading === w.reading && key === raw ? 1 : 0),
      })
      seen.add(id)
    }
  }
  if (!term && !latin) return []
  for (const w of words) check(w)
  for (const w of contextWords) check(w)
  for (const w of supplemental) check(w)
  return result
    .sort((a, b) => a.score - b.score || a.rank - b.rank || a.word.term.length - b.word.term.length)
    .slice(0, 50)
    .map((t) => t.word)
}
export function rubySuffix(s: string, r: string) {
  const prefix = s.match(/^[ぁ-ゖ]+/)?.[0] || ''
  const suffix = s.match(/[ぁ-ゖ]+$/)?.[0] || ''
  const left = r.startsWith(prefix) ? prefix : '',
    right = r.endsWith(suffix) ? suffix : ''
  if (left.length + right.length >= r.length) return ['', s, r, '']
  return [
    left,
    s.slice(left.length, s.length - right.length),
    r.slice(left.length, r.length - right.length),
    right,
  ]
}
export type Difference = { index: number; given: string; want: string; note: string }
function changeType(a: string, b: string) {
  if (/[っ]/.test(a + b)) return '促音「っ」占一拍，先堵住气流再发下一音。'
  if (/[ゃゅょぁぃぅぇぉ]/.test(a + b)) return '核对小写假名。拗音两字合一拍，普通大小的字各占一拍。'
  if (/[ー]/.test(a + b) || ((!a || !b) && /[ういあえお]/.test(a + b)))
    return '核对长音与元音。留意这拍是否应写出。'
  if (/ん/.test(a + b)) return '拨音「ん」单占一拍，别吞掉或多加。'
  if (a && b && a.normalize('NFD')[0] === b.normalize('NFD')[0])
    return '核对右上角的浊点或半浊点，清浊差异会改变词义。'
  if (['わは', 'はわ', 'えへ', 'へえ', 'おを', 'をお'].includes(a + b))
    return '助词的读音和写法有区别。话题写は，方向写へ，宾语写を。'
  return !a ? '漏写，补上这一处。' : !b ? '多写，删去这一处。' : '核对这一处的字形和读音。'
}
function align(given: string, want: string) {
  const x = Array.from(given.slice(0, 500)),
    y = Array.from(want.slice(0, 500))
  const m = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1))
  for (let i = 0; i <= x.length; i++) m[i][0] = i
  for (let j = 1; j <= y.length; j++) m[0][j] = j
  for (let i = 1; i <= x.length; i++)
    for (let j = 1; j <= y.length; j++) {
      m[i][j] = Math.min(
        m[i - 1][j] + 1,
        m[i][j - 1] + 1,
        m[i - 1][j - 1] + Number(x[i - 1] !== y[j - 1]),
      )
    }
  const diffs: Difference[] = []
  let i = x.length,
    j = y.length
  while (i || j) {
    if (i && j && x[i - 1] === y[j - 1]) {
      i--
      j--
      continue
    }
    let a = '',
      b = ''
    if (i && j && m[i - 1][j - 1] + 1 === m[i][j]) {
      a = x[--i]
      b = y[--j]
    } else if (j && m[i][j - 1] + 1 === m[i][j]) b = y[--j]
    else a = x[--i]
    diffs.unshift({ index: j + 1, given: a, want: b, note: changeType(a, b) })
  }
  const distance = diffs.length + Math.max(0, given.length - 500)
  return { diffs, distance, want }
}
function expandReading(input: string, expected: string) {
  let expanded = input
  for (const [term, r] of [...segments(expected)].sort((a, b) => b[0].length - a[0].length)) {
    if (r && /[一-龯々]/.test(term)) expanded = expanded.replaceAll(term, r)
  }
  return normalize(expanded)
}
export function compareText(input: string, target: string, kana = kanaOf(target)) {
  const value = normalize(input)
  const attempts = [align(value, normalize(target))]
  if (kana !== target) attempts.push(align(expandReading(input, target), normalize(kana)))
  const best = attempts.sort((a, b) => a.distance - b.distance)[0]
  const exact = value.length > 0 && value.length <= 500 && best.distance === 0
  const score = exact
    ? 100
    : Math.min(
        99,
        Math.max(0, Math.round(100 * (1 - best.distance / Math.max(value.length, best.want.length, 1)))),
      )
  return { exact, score, distance: best.distance, diffs: best.diffs.slice(0, 10), target, reading: kana }
}
