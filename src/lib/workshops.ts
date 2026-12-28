import type { Segment } from './japanese'
import type { Cue } from './profile'
export type Rule = {
  id: string
  section: string
  title: string
  label: string
  explanation: string
  limit: string
}
export type ReadingCase = {
  kind: 'sound'
  group: string
  term: string
  reading: string
  zh: string
  hint: string
  han: string
  pinyin: string
  focus: string
  alternatives: string[]
}
export type MeaningCase = {
  kind: 'meaning'
  group: string
  term: string
  reading: string
  zh: string
  trap: string
  explain: string
  example: string
  translation: string
}
export type WorkshopItem = ReadingCase | MeaningCase
export type SoundWorkshop = { rules: Rule[]; items: ReadingCase[] }
export type ContrastWorkshop = { items: MeaningCase[]; ruby: Record<string, Segment[]> }
export function parseReadings(source: string): SoundWorkshop {
  const rules: Rule[] = [],
    items: ReadingCase[] = []
  const terms = new Set<string>()
  for (const line of source.trim().split(/\r?\n/)) {
    if (line.startsWith('@')) {
      const [id, section, title, label, explanation, limit] = line.slice(1).split('|')
      if (!id || !title || !limit || !explanation || rules.some((r) => r.id === id))
        throw Error('Invalid sound rule ' + line)
      rules.push({ id, section, title, label, explanation, limit })
    } else if (line.trim()) {
      const [han, pinyin, term, reading, focus, zh, a, b, hint] = line.split('|')
      if (
        !term?.includes(han) ||
        terms.has(term) ||
        !reading.includes(focus) ||
        !hint ||
        !zh ||
        new Set([a, b, reading]).size !== 3 ||
        ![reading, a, b].every((t) => /^[ぁ-ゖー]+$/.test(t))
      )
        throw Error('Invalid exercise ' + line)
      terms.add(term)
      items.push({
        kind: 'sound',
        group: rules.at(-1)!.id,
        term,
        reading,
        focus,
        han,
        pinyin,
        zh,
        alternatives: [a, b],
        hint,
      })
    }
  }
  return { rules, items }
}
export const audioFor = (w: WorkshopItem) =>
  (w.kind === 'sound' ? 'onyomi:' : '') + w.term + '・' + w.reading
export const workshopId = (w: WorkshopItem) => 'l1:' + w.kind + ':' + w.term
export function questionFor(entry: WorkshopItem) {
  if (entry.kind === 'sound')
    return {
      prompt: '「' + entry.term + '」表示“' + entry.zh + '”时怎么读？',
      answer: entry.reading,
      choices: [entry.reading, ...entry.alternatives],
      why: entry.hint,
    }
  return {
    prompt: '句中的「' + entry.term + '」是什么意思？\n' + entry.example,
    answer: entry.zh,
    choices: [entry.zh, entry.trap],
    why: entry.translation + '\n' + entry.explain,
  }
}
export function workshopCue(entry: WorkshopItem, day: number): Cue {
  const sound = entry.kind === 'sound'
  const task = questionFor(entry)
  return {
    id: workshopId(entry),
    day,
    skill: '词汇',
    kind: sound ? '汉字' : '单词',
    front: task.prompt,
    back: entry.reading + ' · ' + entry.zh + '\n' + task.why,
    audio: sound ? audioFor(entry) : entry.example,
  }
}
export function workshopName(id: string) {
  return id.includes('l1:sound:') ? '汉字音读' : id.includes('l1:meaning:') ? '同形异义' : ''
}

export function workshopOrigin(id: string) {
  const matched = /^(?:err:)?l1:(meaning|sound):(.+)$/.exec(id)
  if (!matched) return undefined
  const kind = matched[1],
    term = matched[2]
  return {
    term,
    kind,
    route: kind === 'sound' ? 'sound-laws' : 'contrast',
    label: workshopName(id),
    setting: 'workshop:' + kind,
  }
}
