// Usage: node scripts/pilot-summary.mjs ./returns/*.json
// Only process explicitly supplied local exports. Neither filenames, sample IDs
// nor per-person rows are printed. Retention is conditional on returned data.
import { readFileSync, statSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { tsImport } from 'tsx/esm/api'
const { reportSchema, rooms } = await tsImport('../src/pilot/metrics.ts', import.meta.url)

const rate = (hits, eligible) => ({
  hits,
  eligible,
  percent: eligible ? Math.round((hits * 1000) / eligible) / 10 : null,
})
function tally(samples) {
  const fresh = samples.filter((s) => s.closedDays > 0 && s.first.fresh)
  const first = (field) => rate(fresh.filter((s) => s.first[field]).length, fresh.length)
  const retention = Object.fromEntries(
    [1, 7, 14].map((n) => {
      const closed = samples.filter((s) => s.closedDays > n)
      return [
        'D' + n,
        rate(closed.filter((s) => s.days.some((v) => v.day === n && v.active)).length, closed.length),
      ]
    }),
  )
  const leftAt = { unopened: 0, step1: 0, step2: 0, step3: 0, step4: 0 }
  for (const s of fresh) {
    if (s.first.finished) continue
    leftAt[s.first.step ? 'step' + s.first.step : 'unopened']++
  }
  const emptyCounts = () => Object.fromEntries(rooms.map((room) => [room, 0]))
  const lastScreen = emptyCounts(),
    reached = emptyCounts()
  for (const s of samples) {
    const firstDay = s.days.find((day) => day.day === 0)
    if (firstDay && s.closedDays > 0) lastScreen[firstDay.last]++
    for (const area of new Set(s.days.flatMap((day) => day.areas))) reached[area]++
  }
  const all = samples.flatMap((s) => Object.values(s.responses))
  const clean = all.filter((a) => !a.assisted)
  const available = samples.reduce((n, s) => n + s.available.length, 0)
  const trials = samples.filter((s) => s.available.length)
  return {
    participants: samples.length,
    firstDay: {
      inProgress: samples.filter((s) => !s.closedDays).length,
      startedBeforeEnrollment: samples.filter((s) => !s.first.fresh).length,
      opened: first('step'),
      heardBothParts: first('heard'),
      completed: first('finished'),
      independent: first('independent'),
      incompleteAt: leftAt,
      lastScreen,
    },
    retention,
    screensReached: reached,
    transfer: {
      participants: rate(trials.filter((s) => Object.keys(s.responses).length).length, trials.length),
      answered: rate(all.length, available),
      assisted: all.length - clean.length,
      independentFirstCorrect: rate(clean.filter((a) => a.correct).length, clean.length),
    },
  }
}
export function summarize(raw) {
  const unique = new Map()
  for (const value of raw) {
    const s = reportSchema.safeParse(value)
    if (!s.success) throw Error('仅接受由「内测记录」导出的匿名 JSON。')
    const next = s.data,
      prev = unique.get(next.sample)
    if (prev) {
      if (prev.group !== next.group || prev.first.fresh !== next.first.fresh)
        throw Error('同一份内测出现互相矛盾的资料，无法汇总。')
      if (prev.version === next.version && prev.closedDays === next.closedDays) {
        const { available: oldReady, ...before } = prev,
          { available: newReady, ...after } = next
        // Two exports on the same calendar day may straddle a 168-hour
        // eligibility boundary, even though no learner interactions occurred.
        if (JSON.stringify(before) !== JSON.stringify(after))
          throw Error('同次导出有冲突，请只保留最新一份。')
        if (newReady.every((n) => oldReady.includes(n))) continue
        if (!oldReady.every((n) => newReady.includes(n))) throw Error('新题记录有冲突。')
      }
      if (
        prev.version > next.version ||
        (prev.version === next.version && prev.closedDays > next.closedDays)
      )
        continue
    }
    unique.set(next.sample, next)
  }
  const rows = Array.from(unique.values())
  return {
    basis:
      '每次加入按匿名编号去重。D0 为加入当地当天。D1、D7、D14 只计已结束的自然日，须有前台操作。未交回的记录不可观测。未答和使用提示的题不算进独立首答正确率。无有效分母时百分比为 null。',
    interpretation:
      '首站只计在加入当天尚未开始该站的人。最后停留页和未完成步骤是排查线索，不能据此认定退出原因。每站首答仅观察满 168 小时后出现的新纸条。',
    received: raw.length,
    duplicateExports: raw.length - rows.length,
    all: tally(rows),
    stations: Array.from({ length: 11 }, (_, i) => {
      const station = i + 1
      const eligible = rows.filter((r) => r.available.includes(station))
      const answers = eligible.map((r) => r.responses[station]).filter(Boolean)
      const clean = answers.filter((answer) => !answer.assisted)
      return {
        station,
        answered: rate(answers.length, eligible.length),
        assisted: answers.length - clean.length,
        independentFirstCorrect: rate(clean.filter((answer) => answer.correct).length, clean.length),
      }
    }),
    cohorts: Object.fromEntries(
      ['beginner', 'advanced', 'other'].map((group) => [
        group,
        tally(rows.filter((r) => r.group === group)),
      ]),
    ),
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const paths = process.argv.slice(2)
    if (!paths.length) throw Error()
    const raw = paths.flatMap((path) => {
      const stat = statSync(path)
      if (!stat.isFile() || stat.size > 2 * 1024 * 1024) throw Error()
      const obj = JSON.parse(readFileSync(path, 'utf8'))
      return Array.isArray(obj) ? obj : [obj]
    })
    if (!raw.length) throw Error()
    console.log(JSON.stringify(summarize(raw), null, 2))
  } catch {
    console.error(
      '请提供内测导出的 JSON 文件，并检查是否有存档、损坏或冲突的版本。用法为 node scripts/pilot-summary.mjs ./returns/*.json',
    )
    process.exitCode = 1
  }
}
