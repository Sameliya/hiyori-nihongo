/** Indices refer to authored order and start at zero. The player sees a shuffled set. */
type Base = {
  prompt: string
  /** A posted notice or a speaker's own words. Use Japanese where appropriate. */
  note?: string
  /** 'dialogue' plays all lines, an array chooses indices from listen, 'passage' plays the reading. */
  audio?: 'dialogue' | 'passage' | number[]
  hint: string
  /** A consequence or clue on a failed delivery. Don't give the answer away. */
  miss: string
  /** Result that also makes the linguistic clue clear. */
  win: string
  /** Zero-based. For dials: index of selected value per dial, excluding the label. */
  answer: number[]
  also?: number[][]
}
export type Pieces = {
  /** pick: one action, quote: one piece of evidence, pack: unordered subset.
   * order: timeline, say: sentence strips (tap in sequence), match: attach one item to each slot. */
  mode: 'pick' | 'quote' | 'pack' | 'order' | 'say' | 'match'
  items: string[]
  /** Required only for match. All slots are filled from the same bank of distinct items. */
  slots?: string[]
}
export type Dials = {
  mode: 'dial'
  /** Each row is [label, first choice, second choice, ...]. */
  dials: [string, string, string, ...string[]][]
}
export type Beat = Base & (Pieces | Dials)
export type Echo = {
  /** Short new scene or request in Chinese, no disclosure of correct Japanese. */
  prompt: string
  /** A new Japanese sentence containing exactly one ＿＿ (two full-width underscores). */
  line: string
  /** All valid inputs, including accepted kana spellings when typing. */
  accept: string[]
  /** Supply two or three wrong Japanese answers for a choice question; omit to require typing. */
  distractors?: string[]
  why: string
}
export type Trip = {
  day: number
  title: string
  action: string
  /** First sentence the traveller hears on arriving. */
  intro: string
  /** Three connected acts. At least one uses a real recording from this lesson. */
  scenes: [Beat, Beat, Beat]
  /** A real choice between two roles or destinations before scene 2 or 3.
   * The first path uses scenes[at], the second path replaces it with other. */
  fork: { at: 1 | 2; prompt: string; paths: [string, string]; other: Beat }
  /** A short, specific incident remembered afterwards. */
  ending: string
  /** One new context for delayed discrimination, one for active recall. */
  echoes: [Echo, Echo]
}
