/**
 * Editorial exercise for the travelling newsletter. The first choice in the
 * source is always the key. The UI shuffles choices on both sides separately.
 */
export type PressNote = {
  pattern: string
  link: string
  sense: string
  proof: [sentence: string, correct: string, other: string, other: string, why: string]
  news: [sentence: string, correct: string, other: string, other: string, why: string]
}

export type Issue = { day: number; notes: PressNote[] }
