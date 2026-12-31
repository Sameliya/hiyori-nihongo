import { dayLabel } from '../lib/course'
import { readRecord } from '../lib/domains'
import { examName } from '../lib/exam'
import type { Profile } from '../lib/profile'
import { matchesPaper, isFull } from '../lib/editions'
import { officePage, officeKey, readOffice, finished } from '../postoffice/game'
import { duration, readTrial, trialKey } from '../trial/engine'

export type Bookmark = { name: string; route: string; detail: string; deadline?: number }
type Assessment = Bookmark & { restricted: boolean; n1: boolean }
export function assessments(
  p: Pick<Profile, 'drafts' | 'attempts' | 'domains'>,
  shorts: { id: string; name: string }[],
): Assessment[] {
  const tasks: Assessment[] = []
  for (const a of Object.values(p.attempts)) {
    if (!matchesPaper(a.id, a)) continue
    const ticking = a.timed && !a.break
    tasks.push({
      restricted: ticking,
      n1: isFull(a.id),
      name: examName(a.id),
      route: 'exam/' + a.id,
      deadline: ticking ? a.deadline : undefined,
      detail: a.break
        ? '上一场已交，休息后再继续'
        : '第 ' + (a.index + 1) + ' 题' + (ticking ? '（计时中）' : '（已保存）'),
    })
  }
  for (const t of shorts) {
    const a = readTrial(readRecord(p, trialKey(t.id)))?.current
    if (!a || a.phase === 'result') continue
    tasks.push({
      restricted: a.phase !== 'pause',
      n1: true,
      name: '短卷《' + t.name + '》',
      route: 'trial/' + t.id,
      deadline: a.phase === 'writing' ? a.begin + duration : undefined,
      detail:
        a.phase === 'pause'
          ? '笔试已交，接着听留言'
          : '第 ' + (a.index + 1) + ' 题' + (a.phase === 'writing' ? '（计时中）' : '（听力）'),
    })
  }
  return tasks.sort(
    (a, b) =>
      (a.deadline ?? Infinity) - (b.deadline ?? Infinity) || Number(b.restricted) - Number(a.restricted),
  )
}
export function currentWork(
  p: Pick<Profile, 'drafts' | 'attempts' | 'domains'>,
  shorts: { id: string; name: string }[],
): Bookmark | undefined {
  const active = assessments(p, shorts)[0]
  if (active) return active
  const n = Number(p.drafts[officePage])
  if (Number.isInteger(n) && n > 0 && n <= 100) {
    const r = readOffice(readRecord(p, officeKey(n)))?.round
    if (r && !finished(r))
      return {
        name: dayLabel(n) + '小邮局',
        route: 'office/' + n,
        detail: '接着投递第 ' + (r.results.length + 1) + ' 封',
      }
  }
}
