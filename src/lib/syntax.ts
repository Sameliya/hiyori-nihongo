import type { Course } from './course'
export type SentencePlan = {
  depth: number[]
  focus: Record<number, string>
  reading: string
  predicate: number
}
export function parseSyntax(source: string, courses: Course[]) {
  const plans = new Map<number, SentencePlan>()
  for (const line of source.trim().split(/\r?\n/)) {
    const [n, encoded, reading, ...clips] = line.split('|')
    const day = Number(n),
      lesson = courses[day - 1]
    if (!lesson || day !== lesson.day || plans.has(day)) throw Error('Duplicate or invalid day ' + n)
    const parts = lesson.parts
    const shown = parts.filter((p) => p.tag !== '省略')
    if (
      encoded.length !== shown.length ||
      !/^[0-3]+$/.test(encoded) ||
      !encoded.includes('0') ||
      !reading ||
      reading.length < 18
    )
      throw Error('Incomplete clause map ' + n)
    let i = 0
    const depth = parts.map((p) => (p.tag === '省略' ? -1 : Number(encoded[i++])))
    const focus: Record<number, string> = {}
    for (const raw of clips) {
      const [index, anchor] = raw.split('@')
      const k = Number(index)
      if (depth[k] !== 0 || !anchor || !parts[k].text.includes(anchor) || focus[k])
        throw Error('Misaligned focus ' + n + ' ' + raw)
      focus[k] = anchor
    }
    const predicate = depth.lastIndexOf(0)
    if (shown.map((p) => p.text).join('').length === 0) throw Error('Empty sentence ' + n)
    plans.set(day, { depth, focus, reading, predicate })
  }
  if (plans.size !== courses.length) throw Error('Missing syntax records')
  return plans
}
