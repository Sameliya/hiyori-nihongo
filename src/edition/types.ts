export const desks = ['society', 'science', 'business', 'debate'] as const
export type Desk = (typeof desks)[number]
export type Pattern = { form: string; gloss: string; example: string }
export type Term = { term: string; reading: string; zh: string }
export type Dispatch = {
  id: string
  title: string
  scene: string
  mode: 'read' | 'listen'
  passage: string
  ask: string
  options: [string, string, string, string]
  key: number
  proof: string
  evidenceAsk: string
  corroboration?: string[]
  skill?: '要点理解' | '课题理解' | '概要理解'
  why: string
  patterns: Pattern[]
  words: Term[]
}
