import { formName } from '../lib/editions'
import { sectionOf, remedialPath, type fullSummary } from './progress'
import type { Bank } from '../lib/course'

type Submission = ReturnType<typeof fullSummary>
type PaperDirectory = Record<string, { topics?: string[] }>
type Assignment = { id: string; n: number }
export type Focus = {
  skill: Bank
  name: string
  total: number
  missed: number
  affected: number
  review: Assignment[]
}
export const focusPath = ({ id, n }: Assignment, step = 1) => remedialPath(id, n) + '/set-' + step
export const stepFrom = (value?: string) => (/^set-[1-3]$/.test(value ?? '') ? Number(value!.at(-1)) : 0)

export function benchmark(rows: Submission[], tests: PaperDirectory) {
  const valid = rows.filter((r) => r.complete && r.first).sort((a, b) => a.first!.at - b.first!.at)
  const latest = valid.at(-1)
  // The latest eligible pair must be separated from submission to start,
  // not merely fall on different calendar dates.
  const earlier = latest
    ? valid.findLast((e) => e.id !== latest.id && latest.first!.sitting.start - e.first!.at >= 86400000)
    : undefined
  const pair = earlier && latest ? { earlier, latest } : undefined
  const groups = new Map<string, Focus>()
  for (const r of valid) {
    const counted = new Set<string>()
    const labels = tests[r.id]?.topics
    if (labels?.length !== 101) continue
    for (const [i, name] of labels.entries()) {
      const n = i + 1
      const skill = sectionOf(n)
      const key = skill + '-' + name
      const topic: Focus = groups.get(key) ?? {
        skill,
        name,
        total: 0,
        missed: 0,
        affected: 0,
        review: [],
      }
      topic.total++
      if (r.misses.includes(n)) {
        topic.missed++
        if (!counted.has(key)) topic.affected++
        counted.add(key)
        if (r.todo.includes(n)) topic.review.push({ id: r.id, n })
      }
      groups.set(key, topic)
    }
  }
  for (const group of groups.values()) {
    // Alternate papers inside one skill so the player sees distinct passages.
    const order = valid.map((e) => group.review.filter((q) => q.id === e.id))
    group.review = Array.from({ length: Math.max(0, ...order.map((r) => r.length)) }, (_, i) =>
      order.flatMap((r) => (r[i] ? [r[i]] : [])),
    ).flat()
  }
  const all = [...groups.values()].sort(
    (a, b) => b.affected - a.affected || b.missed / b.total - a.missed / a.total || b.missed - a.missed,
  )
  const pending = all.filter((t) => t.review.length)
  return { pair, all, pending, latest }
}

const notes: Record<string, string> = {
  汉字读音: '先在原句里读出整个词，再单独看容易看错的字。注意促音和长音。',
  文脉规定: '遮住空格，用前后两句猜出动作或态度，再把选项放回去读。',
  近义替换: '换词后，再听一听肯定程度和说话人的态度有没有变。',
  词语用法: '把词和旁边的动词、助词连起来读。常见搭配能排除一半看似合适的选项。',
  语法形式: '先看前面接哪种词形，再看后半句是在让步、推测还是下结论。',
  句子排序: '先把能连在一起的两个短语圈成一组，再从句末往前排。',
  文章语法: '连前一句和后一句一起读。先找出哪个人正在说话，再补指代和连接词。',
  短篇理解: '用手指指住题目问的那件事，找一句能直接回答的原话。',
  中篇理解: '给每段写个短标题，再回到题干找该段的限定词。',
  长篇理解: '先用一句话复述作者的判断，再找出例子究竟支持哪半句。',
  论点理解: '把作者引述的别人的意见单独标出来，再找作者自己赞同的部分。',
  信息检索: '把时间、对象和例外逐条核对。留意限制条件在哪一行结束。',
  任务理解: '先记清要做事的人，再按时间写出第一件事。后来撤回的安排要划掉。',
  要点理解: '留意说话人改口的地方。只记下最后仍然有效的条件。',
  概要理解: '听完先别选，把说话人的主张压缩成一句话，再检查选项。',
  即时应答: '先听句末语气，判断对方是在请求、婉拒还是确认，再接下一句。',
}
export function adviceFor(q: { bank: Bank; type: string }) {
  if (q.type === '综合理解')
    return q.bank === '听力'
      ? '给每位说话人留一行，改口时先划掉旧决定。最后按提问找对那一行。'
      : '把两份材料的意见分成两栏，分别圈出相同的条件和分歧。'
  return (
    notes[q.type] ??
    {
      听力: '先记人物和最后的决定，再听一遍转折处。',
      语法: '先核对接续，再看后半句的语气。',
      词汇: '结合搭配和读音，试着造一个新句子。',
      阅读: '在原文里找一句直接支持结论的话。',
    }[q.bank]
  )
}
export function setLink(
  current: Submission,
  n: number,
  step: number,
  papers: Submission[],
  tests: PaperDirectory,
) {
  if (!step || !current.complete || !current.misses.includes(n)) return
  const topic = tests[current.id]?.topics?.[n - 1]
  const item = benchmark(papers, tests).all.find((t) => t.skill === sectionOf(n) && t.name === topic)
  if (!item) return
  // Completing a question removes it from the queue. Rotate relative to the
  // paper that was just open instead of restarting from the first form.
  const order = papers
    .filter((row) => row.complete && row.first)
    .sort((a, b) => a.first!.at - b.first!.at)
    .map((row) => row.id)
  const offset = order.indexOf(current.id) + 1
  const next = [...order.slice(offset), ...order.slice(0, offset)]
    .map((id) => item.review.find((q) => q.id === id && (q.id !== current.id || q.n !== n)))
    .find(Boolean)
  return {
    title: item.name,
    step,
    more:
      step < 3 && next
        ? { name: formName(next.id) + ' · 第 ' + next.n + ' 题', route: focusPath(next, step + 1) }
        : undefined,
  }
}
