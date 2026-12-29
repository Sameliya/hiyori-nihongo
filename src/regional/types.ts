export type Kind = 'walk' | 'frame' | 'trim' | 'beads'
export type Branch = 0 | 1
export type Source = { day: number; clips: string[] }
export type Challenge = {
  name: string
  task: string
  note: string
  labels: string[]
  answer: number[]
  ask: string
  evidence: string[]
  proof: number[]
  miss: string
  explain: string
  win: string
}
export type Round = Challenge &
  Source & {
    kind: Kind
    start?: number
    alt?: Partial<Challenge>
  }
export type Mission = {
  day: number
  id: string
  title: string
  lead: string
  finish: string
  memory: { day: number; slot: number; choices: [string, string]; callbacks: [string, string] }
  rounds: [Round, Round, Round]
}
export const puzzle = (m: Mission, stage: number, b: Branch): Round => {
  const base = m.rounds[stage]
  return b === 1 && base.alt ? { ...base, ...base.alt } : base
}
