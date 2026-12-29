import { trips as kyushu } from './kyushu'
import { trips as port } from './port'
import { trips as kansai } from './kansai'
import { trips as river } from './river'
import { trips as hills } from './hills'
import { trips as yokohama } from './yokohama'
import { trips as festival } from './festival'
import { trips as snow } from './snow'
import { trips as tokyo } from './tokyo'
import { echoes } from './keepsakes'

export const trips = [
  ...kyushu,
  ...port,
  ...kansai,
  ...river,
  ...hills,
  ...yokohama,
  ...festival,
  ...snow,
  ...tokyo,
]
export const byDay = new Map(trips.map((t) => [t.day, t]))
export const returnsFor = (day: number) => byDay.get(day)?.echoes ?? echoes[day]
export function routeFor(day: number) {
  const trip = byDay.get(day)
  if (!returnsFor(day)) throw Error('缺少第 ' + day + ' 站的回访题')
  if (!trip) return { echoes: echoes[day] }
  return { trip }
}
