import { readRecord } from '../lib/domains'
import { canCheck, checkpointStatus } from '../checkpoint/engine'
import { latest } from '../checkpoint/schema'
import { dutyKey, dutyPath, readDuty, shiftDue } from '../duty/record'
import { flashKey, nodeDue, scheduledCard, lessonTopic, topicKey } from '../knowledge/schedule'
import { dateKey, type Profile } from '../lib/profile'
import { slips } from '../pilot/slips'
import { transferPlan } from '../pilot/transfer'
import { chapters } from '../story/chapters'
import { reminderSignature, type Local, type Reminder, type ReminderKind } from './runtime'

export type Choices = Record<ReminderKind, boolean>
export type Slots = Record<number, number>
export const disabled: Choices = { call: false, note: false, review: false }
const messages = {
  call: ['有一通回电', '值班时留下的电话，现在可以回了。'],
  note: ['七日纸条', '上次听懂的那句话，换个场景还能听懂吗？'],
  review: ['今日复习', '有学过的内容到期了，来试着回想一下。'],
}

// Only allow known, internal study destinations from either notification provider.
export function validDestination(route: string) {
  return (
    ['today', 'review', 'journal'].includes(route) ||
    chapters.some((ch) => route === dutyPath(ch.id)) ||
    slips.some((slip) => route === 'transfer/' + slip.day)
  )
}

// Reserve one positive 32-bit id per kind and local date. Defer quiet hours
// rather than firing before the learning activity actually becomes available.
function slot(kind: ReminderKind, due: number) {
  const date = new Date(Math.ceil(due / 1000) * 1000)
  if (date.getHours() >= 21) {
    date.setDate(date.getDate() + 1)
    date.setHours(9, 0, 0, 0)
  } else if (date.getHours() < 9) date.setHours(9, 0, 0, 0)
  const day = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()
  const id = day * 10 + { call: 1, note: 2, review: 3 }[kind]
  return { at: date.getTime(), id }
}

export function planReminders(p: Profile, choices: Choices, now = Date.now(), slots: Slots = {}) {
  const list = new Map<number, Reminder>()
  function add(kind: ReminderKind, due: number | undefined, route: string) {
    if (!due || !Number.isFinite(due)) return
    const { id, at } = slot(kind, due)
    if (!(at > now && id > 0 && id <= 2147483647) || slots[id] <= now) return
    if ((list.get(id)?.at ?? Infinity) <= at) return
    const [title, body] = messages[kind]
    list.set(id, { id, at, kind, title, body, route })
  }
  if (choices.call)
    for (const { id } of chapters) {
      const duty = readDuty(readRecord(p, dutyKey(id)))
      if (!duty?.cards[2]?.closed) add('call', shiftDue(duty), dutyPath(id))
    }
  if (choices.note)
    for (const { slip, due, row } of transferPlan(p, now).inbox) {
      if (
        !row?.first &&
        (row?.shown != null || p.checkpoints?.[slip.day]?.passedAt == null || !choices.review)
      )
        add('note', due, 'transfer/' + slip.day)
    }
  if (choices.review) {
    const reserved = new Set<string>()
    const today = dateKey(now)
    for (const [id, record] of Object.entries(p.checkpoints ?? {})) {
      if (!canCheck(p, Number(id))) continue
      const status = checkpointStatus(p, Number(id), now)
      add('review', status.nextAt, 'today')
      const previous = latest(record.week) ?? latest(record.tomorrow)
      const topic = lessonTopic(Number(id))
      if (topic && (status.due || (previous && previous.at <= now && dateKey(previous.at) === today)))
        reserved.add(topicKey(topic))
    }
    // A missed transfer can set FSRS Again for a minute later. The station
    // does not offer an immediate retry; don't notify for that hidden card.
    function dueForReview(key: string | undefined, at: number) {
      if (!Number.isFinite(at) || (key && reserved.has(key) && dateKey(at) === today)) return
      add('review', at, 'today')
    }
    const covered = new Set<string>()
    for (const card of Object.values(p.cards)) {
      const key = flashKey(card)
      if (key) covered.add(key)
      dueForReview(key, Date.parse(scheduledCard(p, card).memory.due))
    }
    for (const [key, node] of Object.entries(p.knowledge?.nodes ?? {}))
      if (!covered.has(key)) dueForReview(key, nodeDue(node))
  }
  return [...list.values()].sort((a, b) => a.at - b.at || a.id - b.id).slice(0, 32)
}

// Compare against OS state on every reconciliation. A reinstall or manual
// cancellation may have removed alarms without changing the learner's profile.
export async function reconcile(local: Local, reminders: Reminder[], prior: Slots, now = Date.now()) {
  const pending = await local.pending()
  const create = new Map(reminders.map((r) => [r.id, r]))
  const cancel: number[] = []
  for (const old of pending) {
    const wanted = create.get(old.id)
    if (old.signature == null || (wanted && old.signature === reminderSignature(wanted)))
      create.delete(old.id)
    else cancel.push(old.id)
  }
  if (cancel.length) await local.cancel(cancel)
  if (create.size) await local.schedule([...create.values()])
  // Once the first alert has fired, a later due card must not start a second
  // notification for the same date. Keep only a small, device-local receipt.
  const next: Slots = {}
  for (const [key, at] of Object.entries(prior)) if (at <= now && at > now - 2 * 86400000) next[+key] = at
  for (const item of reminders) next[item.id] = item.at
  return next
}
