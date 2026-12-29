/** Only used after a first submission of the associated full-length practice paper. */
export type ContrastExercise = {
  number: number
  /** Word in dictionary form, or the point of grammar/cohesion from the source question. */
  focus: string
  reading?: string
  /** A different short context. Never copy the tested sentence. */
  context: string
  prompt: string
  choices: [string, string, string]
  correct: 0 | 1 | 2
  why: string
}
export type Pointers = {
  number: number
  /** One to three non-overlapping, literal excerpts from this item's own material. */
  evidence: string[]
  /** A short Chinese question to ask while reading or listening again. */
  seek: string
  /** Brief coach's advice about why the tempting interpretation fails. */
  comparison: string
}
