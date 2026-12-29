import grammar from './grammar.json' with { type: 'json' }
import type { Flash, Profile } from '../lib/profile'
import type { KnowledgeType, KnowledgeNode } from './schema'

export type KnowledgeSource = Pick<Profile, 'knowledge'>
export type Topic = { type: KnowledgeType; id: string; label: string; day: number }

export function knowledgeKey(type: KnowledgeType, id: string) {
  const base = id.trim().normalize('NFKC')
  const unit = type === 'grammar' ? base.replace(/^[~〜]+/u, '').replace(/\s+/gu, '') : base
  return type + ':' + unit
}

export function lessonTopic(day: number): Topic | undefined {
  const name = grammar.lessons[day - 1]
  return name ? { type: 'grammar', id: name, label: name, day } : undefined
}

export function articleTopic(day: number, index: number): Topic | undefined {
  const name = grammar.news[day - 61]?.[index]
  return name ? { type: 'grammar', id: name, label: '～' + name, day } : undefined
}

export const topicKey = (item: Pick<Topic, 'type' | 'id'>) => knowledgeKey(item.type, item.id)
export const wordTopic = (id: string, day: number): Topic => ({
  type: 'word',
  id,
  label: id.split('・')[0],
  day,
})
export const glyphTopic = (id: string, day: number): Topic => ({ type: 'kanji', id, label: id, day })
export const hearingTopic = (id: string, day: number, label: string): Topic => ({
  type: 'listening',
  id,
  label,
  day,
})

export function cardTopic(c: Flash): Topic | undefined {
  const workshop = /^l1:(?:sound|meaning):(.+)$/.exec(c.id)
  if (workshop) {
    const reading = c.back.split(' · ')[0]
    if (/^[ぁ-ゖァ-ヶー]+$/u.test(reading)) return wordTopic(workshop[1] + '・' + reading, c.day)
  }
  if (c.kind === '单词' && !c.id.startsWith('custom:')) {
    const id = c.id.startsWith('word:') ? c.id.slice(5) : c.audio
    if (id.includes('・')) return wordTopic(id, c.day)
  }
  if (c.kind === '汉字' && c.id.startsWith('kanji:')) {
    const char = c.id.split(':')[1]
    if (char && [...char].length === 1) return glyphTopic(char, c.day)
  }
  if (/^(?:grammar|week-pin):\d+$/.test(c.id) || /^err:contrast:\d+$/.test(c.id))
    return lessonTopic(c.day)
  const quiz = /^err:d(\d+)-1$/.exec(c.id)
  if (quiz && c.skill === '语法') return lessonTopic(+quiz[1])
  const article = /^press:(\d+):([012])$/.exec(c.id)
  if (article) return articleTopic(+article[1], +article[2])
  // Older lexical cards for unclear meanings and free-form excerpts do not
  // prove knowledge of the day's grammar simply because they share a day.
  return undefined
}
export function flashKey(c: Flash) {
  const topic = cardTopic(c)
  return topic && topicKey(topic)
}
export const nodeDue = (node: KnowledgeNode) => Date.parse(node.memory.due)
export function targetDue(p: KnowledgeSource | undefined, topic: Topic | undefined) {
  return topic ? p?.knowledge?.nodes[topicKey(topic)]?.memory.due : undefined
}

export function scheduledCard(p: KnowledgeSource, c: Flash): Flash {
  if (!p.knowledge) return c
  const key = flashKey(c)
  const next = key && p.knowledge.nodes[key]
  if (!next) return c
  const prev = c.memory
  const shared = next.memory
  // During an optimistic write the edited card can be a revision ahead of
  // the durable knowledge table. Never show an older score in that window.
  if (
    c.kind !== '错题' &&
    prev.last_review &&
    (!shared.last_review ||
      prev.last_review > shared.last_review ||
      (prev.last_review === shared.last_review && prev.reps > shared.reps))
  )
    return c
  return prev === shared ? c : { ...c, memory: shared }
}
export function onePerTopic(cards: Flash[]) {
  const seen = new Set<string>()
  return cards.filter((c) => {
    const key = flashKey(c)
    if (!key) return true
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
