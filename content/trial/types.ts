/** Original practice material only. Never include an existing exam or its transcripts. */
export type Item = {
  ask: string
  options: [string, string, string, string]
  correct: 0 | 1 | 2 | 3
  why: string
}
export type Language = Item & {
  kind: '読み' | '語彙' | '言い換え' | '用法' | '文法' | '文脈'
  text: string
}
export type Reading = {
  kind: '論説' | '比較' | '情報'
  text: string
  items: [Item, Item]
}
export type Voice = 'A' | 'B' | 'narrator'
export type Hearing = Item & {
  kind: '課題' | '要点' | '概要' | '応答' | '統合'
  /** A and B get distinct pitch and speed. Don't include speaker labels in spoken dialogue. */
  script: [Voice, string][]
}
export type Packet = {
  id: string
  name: string
  language: Language[]
  reading: Reading[]
  listening: Hearing[]
}
