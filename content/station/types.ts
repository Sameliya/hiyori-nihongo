export type StationQuestion = {
  // Original stimulus for reading and delayed transfer. No source for the
  // listening item. That question uses the unchanged day-specific quiz track.
  source?: string
  ask: string
  options: [string, string, string]
  key: 0 | 1 | 2
  why: string
}
export type StationPlan = {
  day: number
  topic: string
  words: string[]
  check: [StationQuestion, StationQuestion, StationQuestion]
  tomorrow: StationQuestion
  week: StationQuestion
}
