import { needsOnboarding } from '../station/onboarding'
import { kanaByGlyph } from '../data/kana'
import { enqueue, fix, logEvent, mistake, type Profile } from '../lib/profile'
import { label, task, tickets } from './itinerary'
import type { StarterLane } from './schema'

export function starterDone(p: Pick<Profile, 'starter'>) {
  return p.starter?.[0]?.completed.length === tickets[0].length
}

export type StarterAction = { type: 'begin' } | { type: 'pick'; glyph: string }
export function snapshot(p: Pick<Profile, 'created' | 'starter' | 'onboarding'>, day: number) {
  const prior = p.starter?.[day]
  return {
    day,
    owner: p.created,
    rev: prior?.rev ?? 0,
    path: p.onboarding,
    before: JSON.stringify(prior),
  }
}

// A first miss records a single lapse. Subsequent corrections can finish the
// ticket, but do not add a recognition to the learner's kana table.
function recognize(p: Profile, glyph: string, given: string, corrected: boolean, at: number) {
  const item = kanaByGlyph.get(glyph)!
  const id = 'kana:' + glyph + ':认读'
  const good = glyph === given
  if (!corrected || good)
    logEvent(p, id, '词汇', good, corrected ? 0 : 5, 1, '假名', 0, at, corrected ? 'retry' : 'first')
  if (!good) {
    if (!corrected)
      mistake(
        p,
        {
          id,
          day: 1,
          skill: '词汇',
          prompt: '认一认 · ' + label(glyph),
          given,
          answer: glyph,
          why: item.tip + '。' + item.mouth,
          audio: item.sound,
          options: [glyph, given],
        },
        at,
      )
    return
  }
  fix(p, id, at)
  if (corrected) return
  const marks = (p.kanaLog[glyph] ??= [])
  if (!marks.includes('认读')) marks.push('认读')
  enqueue(
    p,
    {
      id: 'kana:' + glyph,
      day: 1,
      skill: '词汇',
      front: glyph,
      kind: '假名',
      back: item.romaji + ' · ' + item.tip + '\n' + item.mouth,
      audio: item.sound,
    },
    at,
  )
}

export function changeStarter(
  p: Profile,
  expected: ReturnType<typeof snapshot>,
  action: StarterAction,
  now = Date.now(),
) {
  const { day, owner, rev, path } = expected
  if (
    !Number.isSafeInteger(day) ||
    !tickets[day] ||
    p.created !== owner ||
    p.onboarding !== path ||
    !Number.isSafeInteger(now) ||
    now < 0 ||
    now > 253402300799999 - 60000
  )
    return false
  const saved = p.starter?.[day]
  // The same learner can restore a different branch with the same revision.
  if ((saved?.rev ?? 0) !== rev || JSON.stringify(saved) !== expected.before) return false
  const lane: StarterLane = saved ?? { version: 1, rev: 0, seed: p.created % 0x80000000, completed: [] }
  const index = lane.completed.length
  if (index >= tickets[day].length) return false
  const { ticket, answers, choices } = task(day, index, lane.seed)
  let next: StarterLane
  if (action.type === 'begin') {
    if (lane.turn) return false
    next = { ...lane, rev: rev + 1, turn: { at: 0, misses: [], wrong: [] } }
    // Opening a link doesn't choose a path. Only entering the first exercise
    // on a new profile may opt in. A visitor can always keep their placement.
    if (day === 0 && !index && needsOnboarding(p)) {
      p.onboarding = 'zero'
    }
  } else {
    const { turn } = lane
    if (
      !turn ||
      action.type !== 'pick' ||
      !choices.includes(action.glyph) ||
      turn.wrong.includes(action.glyph)
    )
      return false
    const correct = answers[turn.at]
    const assisted = turn.wrong.length > 0
    if (ticket.kind === 'read') recognize(p, correct, action.glyph, assisted, now)
    if (correct !== action.glyph) {
      next = { ...lane, rev: rev + 1, turn: { ...turn, wrong: [...turn.wrong, action.glyph] } }
    } else {
      const misses = assisted ? [...turn.misses, correct] : turn.misses
      if (turn.at + 1 < answers.length) {
        next = { ...lane, rev: rev + 1, turn: { at: turn.at + 1, misses, wrong: [] } }
      } else {
        next = { version: 1, rev: rev + 1, seed: lane.seed, completed: [...lane.completed, misses] }
      }
    }
  }
  ;(p.starter ??= {})[day] = next
  return true
}

export function counts(day: number, lane?: StarterLane) {
  let read = 0,
    spelled = 0,
    corrected = 0
  for (const [i, misses] of lane?.completed.entries() ?? []) {
    const t = tickets[day][i]
    if (t.kind === 'spell') spelled++
    else {
      read += t.glyphs.length - misses.length
      corrected += misses.length
    }
  }
  return { read, spelled, corrected }
}
