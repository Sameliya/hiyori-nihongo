import type { Profile } from '../lib/profile'
import { routes } from '../lib/course'
import { nowPlaying } from '../adventure/memory'
import { checkpointPath, checkpointStatus } from '../checkpoint/engine'
import { starterDone } from '../starter/engine'
import { dayPath } from '../lib/app'
import { currentStop } from '../adventure/route'

export { needsOnboarding } from './onboarding'

type ProgressBook = Pick<
  Profile,
  | 'steps'
  | 'domains'
  | 'drafts'
  | 'checkpoints'
  | 'onboarding'
  | 'placement'
  | 'legacyStations'
  | 'starter'
>
export type Stage = 'learn' | 'practice' | 'test' | 'done'
export function atZero(p: ProgressBook) {
  return p.onboarding === 'zero' && !starterDone(p)
}
export function setPlacement(p: Profile, day: number) {
  if (!routes.some((r) => r.start === day)) return false
  p.onboarding = 'placed'
  p.placement = day
  p.day = day
  delete p.drafts[currentStop]
  return true
}
export function selectStart(p: Profile, choice: 'skipped' | 'zero') {
  p.onboarding = choice
  delete p.placement
  p.day = 1
  delete p.drafts[currentStop]
}

// A frozen session was already validated by the storage layer. Check the
// four deliveries once even when a route draws all one hundred stations.
type Practice = { visited: boolean; finished: boolean; corrected: boolean; helped: boolean; step: number }
const checked = new WeakMap<object, Practice>()
const notStarted: Practice = { visited: false, finished: false, corrected: false, helped: false, step: 0 }
function situation(p: ProgressBook, day: number): Practice {
  const record = p.domains?.adventure?.[day]
  const raw = p.drafts['adventure:v1:' + day]
  if (!raw && !record) return notStarted
  if (record && !raw && checked.has(record)) return checked.get(record)!
  const scene = nowPlaying(day, p)
  if (!scene) return notStarted
  const result = {
    visited: true,
    finished: !!scene.firstRun,
    helped: !!scene.firstRun?.some((s) => s.transcript || s.hint),
    corrected: !!scene.firstRun?.some((s) => s.misses > 0),
    step: scene.history.length,
  }
  if (record && !raw && Object.isFrozen(record)) checked.set(record, result)
  return result
}
export function stationProgress(p: ProgressBook, day: number, now = Date.now()) {
  const learnPath = dayPath(day, 0)
  const practicePath = 'adventure/' + day
  const testPath = checkpointPath(day)
  const steps = p.steps[day] ?? []
  const learned = steps.includes('新知')
  const practice = situation(p, day)
  const practiced = practice.finished
  const result = checkpointStatus(p, day, now)
  const carried = !!p.legacyStations?.includes(day) && steps.includes('小测') && practiced && learned
  const passed = learned && practiced && (result.passed || carried)
  const mastered = passed && result.mastered
  const skipped =
    p.onboarding === 'placed' &&
    day < (p.placement ?? 1) &&
    !learned &&
    !practice.visited &&
    !result.started &&
    !steps.length
  const current: Stage = !learned ? 'learn' : !practiced ? 'practice' : !passed ? 'test' : 'done'
  const needsKana = day === 1 && atZero(p) && !learned
  const nextPath = needsKana
    ? 'starter/0'
    : current === 'learn'
      ? learnPath
      : current === 'practice'
        ? practicePath
        : current === 'test'
          ? testPath
          : 'journal/' + day
  const nextLabel = needsKana
    ? '继续学五十音'
    : current === 'learn'
      ? '开始学习'
      : current === 'practice'
        ? practice.visited
          ? '继续委托'
          : '开始委托'
        : current === 'test'
          ? result.started
            ? '继续小测'
            : '开始小测'
          : '回看本站'
  return {
    day,
    learned,
    practiced,
    passed,
    cleared: passed,
    mastered,
    skipped,
    current,
    nextPath,
    nextLabel,
    learnPath,
    practicePath,
    testPath,
    needsKana,
    lessonPractice: practice,
    carried: carried && !result.passed,
    result,
    independent: passed && result.independent && !practice.helped && !practice.corrected,
  }
}

export function stationTotals(p: ProgressBook, now = Date.now()) {
  let cleared = 0,
    mastered = 0,
    skipped = 0
  const levels = routes.map((r) => {
    const counts = { level: r.level, total: r.end - r.start + 1, cleared: 0, mastered: 0, skipped: 0 }
    for (let day = r.start; day <= r.end; day++) {
      const item = stationProgress(p, day, now)
      if (item.cleared) {
        counts.cleared++
        cleared++
      }
      if (item.mastered) {
        counts.mastered++
        mastered++
      }
      if (item.skipped) {
        counts.skipped++
        skipped++
      }
    }
    return counts
  })
  return { cleared, mastered, skipped, levels }
}
