import { readRecord } from '../lib/domains'
import { directory } from '../lib/resources'
import type { Profile } from '../lib/profile'
export const stops = [
  { day: 1, title: '博多的第一张票', task: '送出车票', steps: 4 },
  { day: 2, title: '玄关里的三把伞', task: '帮林取伞', steps: 4 },
  { day: 7, title: '屋台的最后一单', task: '替师傅核单', steps: 4 },
  { day: 91, title: '小剧场的再演', task: '替观众选座', steps: 4 },
] as const
export type Stop = { day: number; title: string; task: string; steps: 4 }
export function stopFor(day: number): Stop | undefined {
  const special = stops.find((s) => s.day === day)
  if (special) return special
  const info = directory[day - 1]?.stop
  return info ? { ...info, day, steps: 4 } : undefined
}
export const adventurePath = (stop?: Stop) => (stop ? 'adventure/' + stop.day : 'adventure')
export const currentStop = 'adventure:cursor'
export function journalDay(p: Pick<Profile, 'day' | 'drafts' | 'domains'>) {
  const day = Number(p.drafts[currentStop])
  return Number.isInteger(day) && day > 0 && day <= 100 && readRecord(p, 'adventure:v1:' + day)
    ? day
    : p.day
}
