import { stations as start } from './block-01'
import { stations as south } from './block-21'
import { stations as central } from './block-41'
import { stations as north } from './block-61'
import { stations as end } from './block-81'
import type { StationPlan } from './types'

// Build-time only. No future lesson text belongs in the shared directory.
export const stationPlans: readonly StationPlan[] = [...start, ...south, ...central, ...north, ...end]
export function planFor(day: number): StationPlan {
  const plan = stationPlans[day - 1]
  if (!plan || plan.day !== day) throw Error('缺少第 ' + day + ' 站的学习计划')
  return plan
}
