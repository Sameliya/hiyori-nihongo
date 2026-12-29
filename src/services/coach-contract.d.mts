export type WritingKind = '造句' | '翻译' | '作文'
export type WritingRequest = { day: number; type: WritingKind; text: string; required?: number }
export const writingAreas: readonly ['助词', '敬语', '语气', '搭配', '语法', '题意', '书写']
export type WritingEdit = { area: (typeof writingAreas)[number]; from: string; to: string; why: string }
export type WritingFeedback = { summary: string; edits: WritingEdit[]; practice: string }
export function redactWriting(text: string): string
export function writingIssue(type: WritingKind, text: string): string
export function parseWriting(body: unknown): WritingRequest | null
export function parseFeedback(value: unknown, submitted: string): WritingFeedback | null
