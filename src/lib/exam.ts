import { formName, isFull } from './editions'
import { routes, type Bank, type Question } from './course'

export const areas: Bank[] = ['词汇', '语法', '阅读', '听力']
export const groupName = (q: Question) => q.bank + ' · ' + q.type
export type Stage = { name: string; minutes: number; banks: Bank[] }
export function stages(id: string): Stage[] {
  if (id.startsWith('boss')) return [{ name: '周测', minutes: 20, banks: areas }]
  const r = routes.find((r) => r.level === (isFull(id) ? 'N1' : id))!
  const first: Stage[] =
    r.minutes.length === 3
      ? [
          { name: '文字与词汇', minutes: r.minutes[0], banks: ['词汇'] },
          { name: '语法与读解', minutes: r.minutes[1], banks: ['语法', '阅读'] },
        ]
      : [{ name: '语言知识与读解', minutes: r.minutes[0], banks: ['词汇', '语法', '阅读'] }]
  return [...first, { name: '听解', minutes: r.minutes.at(-1)!, banks: ['听力'] }]
}
export function gradeSections(id: string, categories: Bank[], answers: number[]) {
  const boss = id.startsWith('boss')
  const r = routes.find((r) => r.level === (isFull(id) ? 'N1' : id))
  const checks = categories.map((_, i) => answers[i] === 0)
  const right = checks.filter(Boolean).length
  const counts = (banks: Bank[]) => {
    const all = categories.map((bank, i) => (banks.includes(bank) ? i : -1)).filter((i) => i >= 0)
    const hits = all.filter((i) => checks[i]).length
    return { hits, total: all.length, ratio: hits / Math.max(1, all.length) }
  }
  const weigh = (name: string, banks: Bank[], max: number, min: number) => {
    const { hits, total, ratio } = counts(banks)
    const points = Math.round(max * ratio)
    return { name, hits, total, points, max, min, passed: points >= min }
  }
  const parts = boss
    ? [weigh('周测', areas, 100, 70)]
    : [
        ...(r?.minutes.length === 3 && id !== 'N3'
          ? [weigh('语言知识与读解', ['词汇', '语法', '阅读'], 120, 38)]
          : [weigh('语言知识', ['词汇', '语法'], 60, 19), weigh('读解', ['阅读'], 60, 19)]),
        weigh('听解', ['听力'], 60, 19),
      ]
  const score = parts.reduce((n, p) => n + p.points, 0),
    min = r?.pass ?? 70
  return {
    parts,
    score,
    min,
    perfect: boss ? 100 : 180,
    checks,
    right,
    passed: score >= min && parts.every((p) => p.passed),
    breakdown: areas.map((bank) => ({ bank, ...counts([bank]) })).filter((x) => x.total > 0),
  }
}
export function grade(id: string, paper: Question[], answers: number[]) {
  const scored = gradeSections(
    id,
    paper.map((q) => q.bank),
    answers,
  )
  const { checks } = scored
  const byType = [...new Set(paper.map(groupName))]
    .map((type) => {
      const quizzes = paper.map((q, i) => (groupName(q) === type ? i : -1)).filter((i) => i >= 0)
      return {
        type,
        hits: quizzes.filter((i) => checks[i]).length,
        total: quizzes.length,
        indices: quizzes,
      }
    })
    .sort((a, b) => a.hits / a.total - b.hits / b.total || b.total - a.total)
  return {
    ...scored,
    byType,
  }
}
export const examDay = (id: string) =>
  id.startsWith('boss')
    ? Number(id.slice(4))
    : routes.find((r) => r.level === (isFull(id) ? 'N1' : id))!.end
export function examName(id: string) {
  if (id.startsWith('boss')) return '周测（第 ' + Number(id.slice(4)) / 7 + ' 周）'
  if (isFull(id)) return 'N1 模拟考（' + formName(id).slice(3) + '）'
  const zone = routes.find((r) => r.level === id)?.zone
  return id + ' 模拟卷' + (zone ? '（' + zone + '）' : '')
}
export function shuffle(count: number, seed: number) {
  // Stable across refresh, different for every sitting and item.
  let n = (seed ^ 0x9e3779b9) >>> 0
  function random() {
    n = (n + 0x6d2b79f5) | 0
    let t = Math.imul(n ^ (n >>> 15), 1 | n)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const arr = Array.from({ length: count }, (_, i) => i)
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}
