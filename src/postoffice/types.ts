import type { Word } from '../lib/course'

export type MailWord = Word & { origin: '课内' | '课文' | '加练' | '扩充' }
export type Mailbag = { day: number; words: MailWord[] }
