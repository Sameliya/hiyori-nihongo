import { shuffle } from './exam'
import type { Mistake, Profile } from './profile'

type Review = Pick<Mistake, 'id' | 'at' | 'count'>
type Drafts = Profile['drafts']
function mix(input: string) {
  let seed = 2166136261
  for (let i = 0; i < input.length; i++) seed = Math.imul(seed ^ input.charCodeAt(i), 16777619)
  return seed >>> 0
}

// Even an imported mistake with a 300-character ID must fit the draft schema.
const key = (id: string) =>
  'review-order:v1:' + (id.length <= 280 ? id : id.slice(0, 270) + ':' + mix(id))

// The timestamp belongs to the whole exam. Include the question and attempt
// so consecutive misses don't put every correct answer in the same slot.
export function reviewSeed(item: Review, drafts: Drafts, repetition = 0) {
  const turn = drafts[key(item.id)] ?? '0'
  return mix([item.id, item.at, item.count, turn, repetition].join('\n'))
}

// Looking at an explanation need not change the mistake record. Remember a
// separate turn for that case, so a reload repeats the new spoken order.
export function nextReviewSeed(
  item: Review & Pick<Mistake, 'options'>,
  drafts: Drafts,
  previous: number,
) {
  const k = key(item.id)
  const size = item.options?.length ?? 0
  const old = shuffle(size, previous)
  let seed = previous
  for (let i = 0; i < 16; i++) {
    drafts[k] = String(((Number(drafts[k]) || 0) + 1) >>> 0)
    seed = reviewSeed(item, drafts)
    // Always flipping a binary choice would disclose its answer.
    if (size < 3 || shuffle(size, seed).some((v, j) => old[j] !== v)) break
  }
  return seed
}
