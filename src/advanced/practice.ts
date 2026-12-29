import { shuffle } from '../lib/exam'
import { supplementRow, saveSupplement } from '../records/answers'
import { wordId } from '../lib/course'
import { type Profile, type Cue } from '../lib/profile'
import { bundles, type StudyWord } from './vocabulary'

const sounds: Record<string, string> = {
  障壁: '文化の【障壁】を越えるには、通訳だけでは足りない。',
  切望: '学生たちは島での実習を【切望】していた。',
  辛うじて: '遠くの島影が霧の中に【辛うじて】見えた。',
  補う: '足りない材料を地元の野菜で【補う】。',
  和らぐ: '窓を開けると、部屋にこもった暑さが【和らぐ】。',
  是非: '橋の架け替えの【是非】について意見を募る。',
}
export const readings = bundles.flatMap((b) => b.terms).filter((w) => sounds[w.term])
export const groups = [...bundles, { day: 0, title: '六个读音，换一句再试', terms: readings }]
export const cursor = 'advanced:v1:cursor'
export function locate(value?: string) {
  if (!value || !/^\d+\/\d+$/.test(value)) return { group: 0, index: 0 }
  const [group, index] = value.split('/').map(Number)
  if (!Number.isInteger(group) || !Number.isInteger(index) || !groups[group]?.terms[index])
    return { group: 0, index: 0 }
  return { group, index }
}
export function problem(w: StudyWord, reading: boolean) {
  const answer = reading ? w.reading : w.term
  const key = 'advanced:v1:' + (reading ? 'sound:' : 'context:') + w.term
  return { key, answer, sentence: reading ? sounds[w.term] : w.prompt }
}
export function options(w: StudyWord, seed: number) {
  const labels = [w.term, ...w.alternatives]
  return shuffle(labels.length, seed + w.term.charCodeAt(0)).map((i) => labels[i])
}
export function kana(value: string) {
  return value
    .normalize('NFKC')
    .trim()
    .replace(/[ァ-ヶ]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
}
export function progress(p: Profile, q: ReturnType<typeof problem>) {
  const row = supplementRow(p, q.key)
  const first = row?.first
  const correct = first === q.answer
  const repaired = !correct && !!first && row?.fixed === q.answer
  return { first, correct, repaired, solved: correct || repaired }
}
export function record(p: Profile, q: ReturnType<typeof problem>, response: string) {
  if (!response.trim() || response.length > 64) return
  const saved = progress(p, q)
  if (!saved.first) saveSupplement(p, q.key, { first: response })
  else if (!saved.solved && response === q.answer)
    saveSupplement(p, q.key, { first: saved.first, fixed: q.answer })
}
export const practiceWords = bundles.flatMap(({ day, terms }) =>
  terms.map((w) => ({
    day,
    term: w.term,
    reading: w.reading,
    zh: w.zh,
    example: w.example,
    pos: 'N1 加练',
    supplement: true,
  })),
)
export function cueFor(w: StudyWord): Cue {
  const day = bundles.find((b) => b.terms.some((t) => t.term === w.term))!.day
  const key = wordId({ ...w, day, pos: '' })
  return {
    id: 'word:' + key,
    kind: '单词',
    skill: '词汇',
    day,
    front: w.term,
    back: w.reading + ' · ' + w.zh + '\n' + w.phrase + '\n' + w.example,
    audio: key,
  }
}
