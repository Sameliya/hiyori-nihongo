import type { Profile } from '../lib/profile'

export function needsOnboarding(p: Profile) {
  if (p.onboarding !== 'undecided' || p.day !== 1 || p.placement || p.log.length || p.scores.length)
    return false
  if (
    Object.keys(p.drafts).some(
      (k) => (k === 'progress:last-step' || k.startsWith('note:')) && p.drafts[k]?.trim(),
    )
  )
    return false
  return ![
    p.checkpoints,
    p.starter,
    p.steps,
    p.domains,
    p.kanaLog,
    p.attempts,
    p.cards,
    p.items,
    p.finale,
    p.regional,
    p.encounters,
    p.edition?.entries,
    p.features,
    p.transfer,
    p.knowledge?.nodes,
    p.bonds,
    p.mistakes,
    p.awards,
  ].some((s) => s && Object.keys(s).length)
}
