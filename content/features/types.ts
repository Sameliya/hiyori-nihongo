import type { Desk } from '../../src/edition/types'
export type Question = {
  ask: string
  options: [string, string, string, string]
  key: number
  quotes: [string, string]
  why: string
}
export type Feature = {
  id: number
  desk: Desk
  title: string
  sources: [{ label: string; text: string }, { label: string; text: string }]
  questions: [Question, Question, Question]
}
