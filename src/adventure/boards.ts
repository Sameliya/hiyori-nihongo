import type { Beat, Trip } from '../../content/journey/types'
import type { Course } from '../lib/course'
import type { Session, Task } from './session'

export type { Beat }
export type MovePiece =
  { type: 'tile'; index: number } | { type: 'dial'; row: number; value: number } | { type: 'reset' }
const single = (b: Beat) => b.mode === 'pick' || b.mode === 'quote'
const inside = (n: number, length: number) => Number.isInteger(n) && n >= 0 && n < length
/** A negative value is only used for an empty dial. */
export function legalBoard(b: Beat, ink: number[], complete = false) {
  if (b.mode === 'dial') {
    return (
      ink.length === b.dials.length &&
      ink.every((value, row) => (!complete && value === -1) || inside(value, b.dials[row].length - 1))
    )
  }
  if (ink.length !== new Set(ink).size || !ink.every((i) => inside(i, b.items.length))) return false
  if (b.mode === 'pack') return !complete || ink.length > 0
  if (b.mode === 'order' || b.mode === 'say')
    return complete ? ink.length === b.answer.length : ink.length <= b.answer.length
  const count = single(b) ? 1 : b.slots?.length
  return !!count && (complete ? ink.length === count : ink.length <= count)
}
export function arrangement(b: Beat, ink?: number[]) {
  return ink && legalBoard(b, ink) ? ink : b.mode === 'dial' ? b.dials.map(() => -1) : []
}
export function changeBoard(
  b: Beat,
  prior: number[] | undefined,
  change: MovePiece,
): number[] | undefined {
  const ink = arrangement(b, prior)
  if (change.type === 'reset') return arrangement(b)
  if (change.type === 'dial') {
    if (
      b.mode !== 'dial' ||
      !inside(change.row, b.dials.length) ||
      !inside(change.value, b.dials[change.row].length - 1)
    )
      return
    return ink.map((n, i) => (i !== change.row ? n : n === change.value ? -1 : change.value))
  }
  if (b.mode === 'dial' || single(b) || !inside(change.index, b.items.length)) return
  const selected = ink.includes(change.index)
  if (selected) return ink.filter((n) => n !== change.index)
  if (b.mode !== 'pack' && ink.length >= b.answer.length) return
  return [...ink, change.index]
}
export function fitsBeat(b: Beat, ink: number[]) {
  return (
    legalBoard(b, ink, true) &&
    [b.answer, ...(b.also || [])].some(
      (solution) =>
        ink.length === solution.length &&
        solution.every((n, i) => (b.mode === 'pack' ? ink.includes(n) : n === ink[i])),
    )
  )
}
export function entryValue(b: Beat, ink: number[]) {
  return (b.mode === 'pack' ? [...ink].sort((a, b) => a - b) : ink).join('.')
}
export function renderBoard(b: Beat, ink: number[]) {
  if (!legalBoard(b, ink, true)) return ''
  if (b.mode === 'dial')
    return b.dials.map(([name, ...choices], i) => name + ' ' + choices[ink[i]]).join(' · ')
  if (b.mode === 'match') return ink.map((n, i) => b.slots![i] + ' → ' + b.items[n]).join('，')
  return ink.map((i) => b.items[i]).join(b.mode === 'say' ? '' : b.mode === 'pack' ? '、' : ' → ')
}
export function branchAt(trip: Trip, s: Session) {
  const selected = s.history[trip.fork.at]?.last
  return trip.fork.paths.findIndex((p) => p === selected)
}
export function nextBeat(trip: Trip, s: Session): Beat | undefined {
  const step = s.history.length,
    at = trip.fork.at
  if (step === at || step >= 4) return
  const index = step > at ? step - 1 : step
  if (index === at && branchAt(trip, s) === 1) return trip.fork.other
  return trip.scenes[index]
}
export function tripTask(trip: Trip, d: Course, s: Session): Task {
  const b = nextBeat(trip, s)
  if (!b) {
    const { prompt, paths } = trip.fork
    return {
      prompt,
      branch: true,
      choices: paths,
      accepts: (v) => paths.includes(v),
      hint: '选你想走的那一边。两条路上的人，想拜托你的事不一样。',
      success: '',
      feedback: () => '',
    }
  }
  const lines =
    b.audio === 'dialogue'
      ? d.listen.map((t) => t.jp)
      : b.audio === 'passage'
        ? [d.japanese]
        : b.audio?.map((i) => d.listen[i].jp)
  const choices = b.mode === 'dial' || !single(b) ? [] : b.items
  return {
    prompt: b.prompt,
    hint: b.hint,
    success: b.win,
    lines,
    choices,
    beat: b,
    accepts: (v) =>
      choices.length
        ? fitsBeat(b, [choices.indexOf(v)])
        : /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*))*$/.test(v) && fitsBeat(b, v.split('.').map(Number)),
    feedback: () => b.miss,
  }
}
