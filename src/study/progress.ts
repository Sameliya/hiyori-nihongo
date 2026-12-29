import { z } from 'zod'
import type { Bank, Question } from '../lib/course'
import {
  firstPaper,
  fullPapers,
  isFull,
  formName,
  playedThrough,
  independentPaper,
} from '../lib/editions'
import type { Profile, Mistake } from '../lib/profile'
import { readTrial, trialKey } from '../trial/engine'
import { assessments } from './resume'
import { repairSummary, repairPath } from '../trial/repair'
import type { ContrastExercise, Pointers } from '../../content/repair/types'

export type FollowUp = ContrastExercise | Pointers
export const remedialPath = (id: string, n: number) => 'revisit/' + id + '/' + n
export const entryKey = (id: string, n: number) => 'revisit:v1:' + id + ':' + n
const answer = z.int().min(0).max(2)
const check = z.object({
  first: answer.optional(),
  picked: answer.optional(),
  done: z.boolean(),
  proposed: z.array(z.int().min(0).max(999)).max(4),
  seen: z.boolean(),
  heard: z.boolean(),
  replay: z.boolean(),
})
export type Update = z.infer<typeof check>
const base = (): Update => ({ done: false, proposed: [], seen: false, heard: false, replay: false })
type StudyHistory = Pick<Profile, 'scores' | 'attempts' | 'drafts' | 'mistakes'>
export function readEntry(raw?: string): Update {
  if (raw) {
    try {
      return check.parse(JSON.parse(raw))
    } catch {
      /* An invalid draft must not erase a paper. */
    }
  }
  return base()
}
export function examSource(item?: Mistake) {
  const part = item?.id.match(/^exam:(N[1-5]|N1[BC]|boss\d+):(.+)$/)
  if (!part) return
  const id = part[1]
  return {
    label: isFull(id)
      ? formName(id)
      : id.startsWith('boss')
        ? '第 ' + Number(id.slice(4)) / 7 + ' 周'
        : id + ' 模考',
    id,
    question: isFull(id) ? Number(part[2].slice(id.length + 1)) : NaN,
  }
}
export function sourceOf(item?: Mistake) {
  const meta = examSource(item)
  if (
    meta &&
    isFull(meta.id) &&
    Number.isInteger(meta.question) &&
    meta.question > 0 &&
    meta.question <= 101
  )
    return meta
}
export function fullSummary(p: StudyHistory, id: string) {
  const first = firstPaper(p, id)
  const answers = first?.sitting.answers
  const complete = first && independentPaper(first.sitting)
  const count = first ? playedThrough(first.sitting) : 0
  const todo: number[] = [],
    misses: number[] = []
  const hits = [0, 0, 0, 0]
  if (answers)
    answers.forEach((answer, i) => {
      const part = i < 25 ? 0 : i < 45 ? 1 : i < 71 ? 2 : 3
      if (answer !== 0 || (i >= 71 && !first?.sitting.played.includes(i))) {
        misses.push(i + 1)
        if (!readEntry(p.drafts[entryKey(id, i + 1)]).done) todo.push(i + 1)
      } else if (i < 71 || first?.sitting.played.includes(i)) hits[part]++
    })
  return {
    id,
    first,
    damaged: !first && p.scores.some((score) => score.id === id),
    active: p.attempts[id],
    marks: answers?.filter((v) => v >= 0).length ?? 0,
    complete,
    count,
    hits,
    todo,
    misses,
  }
}
export const sectionOf = (n: number): Bank =>
  n <= 25 ? '词汇' : n <= 45 ? '语法' : n <= 71 ? '阅读' : '听力'
export function overview(p: StudyHistory, shorts: { id: string; name: string }[]) {
  const trials = shorts.map((t) => ({
    ...t,
    run: readTrial(p.drafts[trialKey(t.id)]),
    repair: repairSummary(p, t.id),
  }))
  const exam = fullPapers.map((id) => fullSummary(p, id))
  const recorded = exam.filter((e) => e.complete)
  const earliest = Math.min(...recorded.map((e) => e.first!.at))
  const latest = Math.max(...recorded.map((e) => e.first!.sitting.start))
  const unseen = exam.filter((e) => !e.active && !e.first && !e.damaged)
  // Reserve B and C for material further removed from the A-specific vocabulary lessons.
  unseen.sort((a, b) => Number(a.id === 'N1') - Number(b.id === 'N1'))
  const comparable = recorded.length >= 2 && latest - earliest >= 86400000
  const clean = exam.filter((e) => e.first)
  const primary = clean.reduce((total, e) => total.map((n, i) => n + e.hits[i]), [0, 0, 0, 0])
  const independent = recorded.reduce((total, e) => total.map((n, i) => n + e.hits[i]), [0, 0, 0, 0])
  const shortCount = trials.filter((t) => t.run?.firstStats).length
  const shortHits = trials.reduce(
    (totals, t) => {
      const data = t.run?.firstStats
      return data
        ? [totals[0] + data.sections[0], totals[1] + data.sections[1], totals[2] + data.independent]
        : totals
    },
    [0, 0, 0],
  )
  const toReview = Object.values(p.mistakes)
    .filter((t) => !t.solved && clean.some((e) => e.id === sourceOf(t)?.id))
    .sort((a, b) => b.at - a.at)
  const tail = trials.find((t) => t.repair?.pending)
  const running = assessments(p, shorts).find((t) => t.n1)
  const next = clean.find((e) => e.todo.length)
  const fresh = trials.find((t) => t.run === undefined)
  function recommendation() {
    if (running)
      return {
        title: (running.route.startsWith('trial/') ? '继续' : '接着做 ') + running.name,
        why:
          running.deadline != null && running.deadline <= Date.now()
            ? '时间已到，查看答卷。'
            : running.detail,
        route: running.route,
      }
    if (tail)
      return {
        title: '订正短卷 · ' + tail.name,
        why: '有 ' + tail.repair!.pending + ' 题答错、留空或用过辅助。一次练至多三题。',
        route: repairPath(tail.id),
      }
    if (next) {
      const n = next.todo[0]
      return {
        title: formName(next.id) + ' · 第 ' + n + ' 题',
        why:
          n <= 45
            ? '试着在另一句话里用对它。'
            : n <= 71
              ? '回到原文，圈出支持结论的句子。'
              : '听清条件发生变化的那句话。',
        route: remedialPath(next.id, n),
      }
    }
    if (toReview.length)
      return {
        title: '重答一道' + toReview[0].skill + '错题',
        why: '这次先别看上次的答案。',
        issue: toReview[0].id,
      }
    if (!shortCount && fresh)
      return {
        title: '先试一份短卷',
        why: '先用 18 分钟做笔试，再听六段录音。可以分两次完成。',
        route: 'trial/' + fresh.id,
      }
    // After one assisted short test, reserve the long papers for later.
    // A fresh short form offers another chance to listen without a transcript.
    if (fresh && shortCount === 1 && !clean.length) {
      const trial = trials.find((t) => t.run?.firstStats)
      const stats = trial?.run?.firstStats
      if (stats && stats.assistedCount > 0)
        return {
          title: '换一份短卷 · ' + fresh.name,
          why:
            '第一份短卷有 ' +
            stats.assistedCount +
            ' 题重听或看过文字稿。换一组没听过的材料，试试一遍能听懂几题。',
          route: 'trial/' + fresh.id,
        }
    }
    if (unseen.length)
      return {
        title: '留出整段时间，试试 ' + formName(unseen[0].id),
        why: '笔试 110 分钟，听力 55 分钟。想看第一次的独立表现，请直接选限时模式。',
        route: 'exam/' + unseen[0].id,
      }
    if (fresh)
      return {
        title: '换一份短卷 · ' + fresh.name,
        why: '整卷都做过了。这一份短卷还没练过。',
        route: 'trial/' + fresh.id,
      }
    return {
      title: '回到复习队列',
      why: '这批题都已见过。重做可以巩固记忆，想了解新题表现还需换一批材料。',
      route: 'review',
    }
  }
  return {
    exam,
    recorded,
    unseen,
    comparable,
    clean,
    primary,
    independent,
    trials,
    shortCount,
    shortHits,
    toReview,
    recommendation: recommendation(),
  }
}
export type EvidenceLine = { text: string; line: number; target: boolean }
export function parts(q: Question, p: Pointers): EvidenceLine[] {
  const spans = p.evidence.map((s) => [q.material.indexOf(s), q.material.indexOf(s) + s.length])
  const rows: EvidenceLine[] = []
  // A quoted sentence may contain a full stop. Never cut an authored clue in half.
  let offset = 0
  for (const [line, para] of q.material.split('\n').entries()) {
    let start = 0
    for (let i = 1; i <= para.length; i++) {
      if (
        i < para.length &&
        (q.type === '即时应答' || !/[。？！?!]/.test(para[i - 1]) || /[」』）]/.test(para[i]))
      )
        continue
      const end = offset + i
      if (spans.some(([a, b]) => a < end && b > end)) continue
      const text = para.slice(start, i)
      if (text.trim())
        rows.push({ text, line, target: spans.some(([a, b]) => a >= offset + start && b <= end) })
      start = i
    }
    offset += para.length + 1
  }
  return rows
}
export type PracticeAction =
  | { type: 'answer' | 'mark'; position: number }
  | { type: 'compare' | 'clear' | 'finished' | 'heard' | 'reveal' }
export function submitPractice(
  p: Profile,
  id: string,
  q: Question,
  item: FollowUp,
  raw: string | undefined,
  action: PracticeAction,
) {
  const n = item.number
  if (
    !isFull(id) ||
    !Number.isInteger(n) ||
    n < 1 ||
    n > 101 ||
    q.id !== id + '-' + n ||
    q.bank !== sectionOf(n) ||
    'choices' in item !== n <= 45 ||
    !firstPaper(p, id)
  )
    return false
  const key = entryKey(id, n)
  if (p.drafts[key] !== raw) return false
  const s = readEntry(raw)
  if (s.done) return false
  if ('choices' in item) {
    if (action.type === 'clear' && s.picked !== undefined) delete s.picked
    else if (
      action.type === 'answer' &&
      s.picked === undefined &&
      Number.isInteger(action.position) &&
      item.choices[action.position]
    ) {
      s.first ??= action.position
      s.picked = action.position
      s.done = item.correct === action.position
    } else return false
  } else {
    if (action.type === 'heard' && q.bank === '听力' && !s.heard) s.heard = true
    else if (action.type === 'reveal' && q.bank === '听力' && !s.heard && !s.replay) s.replay = true
    else if (q.bank === '听力' && !s.heard && !s.replay) return false
    else if (
      action.type === 'mark' &&
      !s.seen &&
      Number.isInteger(action.position) &&
      (q.type === '即时应答' ? q.answers[action.position] : parts(q, item)[action.position])
    ) {
      if (q.type === '即时应答') s.proposed = [action.position]
      else if (s.proposed.includes(action.position))
        s.proposed = s.proposed.filter((i) => i !== action.position)
      else if (s.proposed.length < 4) s.proposed.push(action.position)
      else return false
    } else if (action.type === 'compare' && !s.seen && s.proposed.length) s.seen = true
    else if (action.type === 'finished' && s.seen) s.done = true
    else return false
  }
  p.drafts[key] = JSON.stringify(s)
  return true
}
