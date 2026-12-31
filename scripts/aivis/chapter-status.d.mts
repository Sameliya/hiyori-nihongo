import type { ChapterPlan } from '../voice-rollout-order'
import type { Tape } from '../vertex-plan'
export function chapterChecks(
  plans: ChapterPlan[],
  evidence?: unknown,
  root?: string,
): (tape: Tape) => 'approved' | 'unreviewed' | 'missing' | 'outdated'
