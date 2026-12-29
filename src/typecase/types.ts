import type { Word } from '../lib/course'

export type Sort = {
  glyph: string
  word: Word
  readings?: string[]
  source: '旅途' | '补充'
}
export type Tray = { day: number; index: number; sorts: Sort[] }
export type Cabinet = { day: number; trays: Tray[] }
export type CabinetLink = { day: number; keys: string; path: string }
