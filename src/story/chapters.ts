import { south } from './south'
import { middle } from './middle'
import { north } from './north'
import type { Chapter } from './types'

export const chapters: Chapter[] = [...south, ...middle, ...north]
export const chapterFor = (day: number) =>
  chapters.find((c) => c.start <= day && day <= c.end) ?? chapters[0]
export const chapterNumber = (ch: Chapter) => String(chapters.indexOf(ch) + 1).padStart(2, '0')
export const letterPath = (day: number) => 'letters/' + day
export function pageArt(day: number) {
  if (day === 2) return 'letter-rain'
  if (day === 7) return 'letter-stall'
  const chapter = chapterFor(day)
  const opening = chapter.id === 'theatre' ? chapter.end : chapter.start
  return day === opening ? 'letter-' + chapter.id : 'station-' + String(day).padStart(3, '0')
}
