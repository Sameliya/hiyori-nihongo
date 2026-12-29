import { areas } from './pilot-fields.mjs'
const rate = (hits, eligible) => ({
  hits,
  eligible,
  percent: eligible ? Math.round((hits * 1000) / eligible) / 10 : null,
})
function transfer(rows, now, station) {
  const samples = rows
    .map(({ data, anchor }) => {
      const candidates = Object.entries(data.due).filter(
        ([key, at]) => (!station || Number(key) === station) && now >= anchor + at * 60000,
      )
      return {
        available: candidates.length,
        answered: candidates.map(([key]) => data.responses[key]).filter(Boolean),
      }
    })
    .filter((s) => s.available > 0)
  const attempts = samples.flatMap((s) => s.answered)
  const alone = attempts.filter((a) => !a.assisted)
  return {
    participants: rate(samples.filter((s) => s.answered.length).length, samples.length),
    answered: rate(
      attempts.length,
      samples.reduce((sum, row) => sum + row.available, 0),
    ),
    assisted: attempts.length - alone.length,
    independentFirstCorrect: rate(alone.filter((a) => a.correct).length, alone.length),
  }
}
function aggregate(rows, now) {
  const mature = (r, i) => now >= r.anchor + r.data.cutoffs[i] * 60000
  const observed = rows.filter((r) => mature(r, 0))
  const fresh = observed.filter((r) => r.data.first.fresh)
  const stationRate = (key) => rate(fresh.filter((r) => r.data.first[key]).length, fresh.length)
  const retention = Object.fromEntries(
    [1, 7, 14].map((day, i) => {
      // Never require a subsequent upload. The original registration is enough
      // to establish eligibility after this participant's observation window.
      const eligible = rows.filter((r) => mature(r, i + 1))
      const returned = eligible.filter((r) => r.data.days.some((d) => d.day === day && d.active))
      return ['D' + day, rate(returned.length, eligible.length)]
    }),
  )
  const reached = Object.fromEntries(areas.map((area) => [area, 0]))
  const last = { unseen: 0 }
  const incompleteAt = { unopened: 0, step1: 0, step2: 0, step3: 0, step4: 0 }
  for (const { data } of fresh)
    if (!data.first.finished) incompleteAt[data.first.step ? 'step' + data.first.step : 'unopened']++
  for (const { data } of observed) {
    const area = data.days.find((d) => d.day === 0)?.last ?? 'unseen'
    last[area] = (last[area] ?? 0) + 1
  }
  for (const { data } of rows)
    for (const area of new Set(data.days.flatMap((d) => d.areas))) reached[area]++
  return {
    registrations: rows.length,
    firstDay: {
      inProgress: rows.length - observed.length,
      alreadyStarted: observed.length - fresh.length,
      opened: stationRate('step'),
      heardBothParts: stationRate('heard'),
      completed: stationRate('finished'),
      independent: stationRate('independent'),
      incompleteAt,
      lastScreen: last,
    },
    retention,
    screensReached: reached,
    transfer: transfer(rows, now),
  }
}
export function summarizeOnline(rows, now) {
  const attempts = rows.flatMap(({ data }) => data.steps)
  const stages = []
  for (let station = 1; station <= 11; station++)
    for (let step = 1; step <= 4; step++) {
      const group = attempts.filter((a) => a.station === station && a.step === step)
      if (!group.length) continue
      const secs = group.map((a) => a.seconds).sort((a, b) => a - b)
      const n = secs.length
      stages.push({
        station,
        step,
        entered: n,
        completed: group.filter((r) => r.done).length,
        medianVisibleSeconds: (secs[Math.floor((n - 1) / 2)] + secs[Math.floor(n / 2)]) / 2,
        withReplays: group.filter((r) => r.replays).length,
        replays: group.reduce((total, r) => total + r.replays, 0),
        readTranscript: group.filter((r) => r.transcript).length,
        usedHint: group.filter((r) => r.hint).length,
        missed: group.filter((r) => r.misses).length,
      })
    }
  return {
    basis:
      '仅含已登记、未撤回且未到清理期的自动回传样本。D1、D7、D14 分母含对应观察日已结束的全体登记者，未收到操作即按未观测到回访计。只打开页面不算活跃。没有合格样本时百分比为 null。',
    all: aggregate(rows, now),
    cohorts: Object.fromEntries(
      ['beginner', 'advanced', 'other'].map((group) => [
        group,
        aggregate(
          rows.filter((r) => r.data.group === group),
          now,
        ),
      ]),
    ),
    stages,
    stations: Array.from({ length: 11 }, (_, i) => ({ station: i + 1, ...transfer(rows, now, i + 1) })),
  }
}
