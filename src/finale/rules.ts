// A board is a row of receiving areas. Each area contains the indexes of its
// contents, or a single half-hour tick for the two clock faces.
export const ends = [7, 11] as const
export type End = (typeof ends)[number]
export type Board = number[][]
export const isEnd = (day: number): day is End => day === 7 || day === 11
export const chapterKey = (day: End) => (day === 7 ? '7' : '11')
export type Kind = 'edit' | 'cash' | 'serve' | 'sort' | 'print' | 'time'
export const sequence: Record<End, Kind[]> = {
  7: ['edit', 'cash', 'serve'],
  11: ['sort', 'print', 'time'],
}
export const table = {
  edit: { targets: ['补送托盘'], pieces: ['拉面', '饺子', '饭团两只'], capacity: 3 },
  cash: { targets: ['找零碟'], pieces: ['500 円', '100 円', '50 円'], capacity: 8 },
  serve: {
    targets: ['妈妈', '一起吃', '说话人'],
    pieces: ['拉面', '饺子', '饭团两只', '热茶', '水'],
    capacity: 2,
  },
  sort: { targets: ['图书馆', '咖啡馆', '邮局'], pieces: ['明信片', '邮票', '信', '船票'], capacity: 1 },
  print: {
    targets: ['早晨的天气', '在哪儿见到海', '当时住哪儿'],
    pieces: ['下雨', '放晴', '画框里', '海边', '山里', '车站前'],
    capacity: 1,
  },
  time: { targets: ['明天 · 喝茶', '周六 · 夜景'], pieces: [], capacity: 1 },
} as const
export const alreadyServed = (seed: number) => seed % 2
export const coinValues = [500, 100, 50]
export const tender = (seed: number) => (seed % 2 ? 2000 : 1500)
export const leadMinutes = (seed: number) => (seed % 2 ? 60 : 30)
export const mealPrice = 500 * 2 + 300
export const changeTotal = (board: Board) => board[0].reduce((sum, i) => sum + coinValues[i], 0)
export const timeText = (tick: number) => 12 + Math.floor(tick / 2) + (tick % 2 ? ':30' : ':00')
export const hourTick = (dx: number, dy: number) =>
  Math.round((Math.atan2(dx, -dy) * 12) / Math.PI + 24) % 24
export const blankBoard = (kind: Kind): Board => table[kind].targets.map(() => [])
const same = (slot: number[], ...ids: number[]) =>
  ids.length === slot.length && [...slot].sort().join() === ids.sort().join()
export function sameBoard(a: Board, b: Board) {
  return a.length === b.length && a.every((s, i) => same(s, ...b[i]))
}
export function validBoard(kind: Kind, board: Board) {
  const set = table[kind]
  const limit = kind === 'time' ? 24 : set.pieces.length
  if (
    board.length !== set.targets.length ||
    board.some(
      (row) => row.length > set.capacity || row.some((i) => !Number.isInteger(i) || i < 0 || i >= limit),
    )
  )
    return false
  const placed = board.flat()
  if (kind === 'sort' || kind === 'print') return new Set(placed).size === placed.length
  if (kind === 'serve')
    return set.pieces.every((_, id) => placed.filter((x) => x === id).length <= (id >= 3 ? 2 : 1))
  return true
}
export const filled = (board: Board) => board.every((slot) => slot.length > 0)
// The first unresolved discrepancy identifies the exact source sentence the
// guest asks the player to find. Null means the whole delivery is right.
export function discrepancy(kind: Kind, board: Board, seed: number): number | null {
  const [a, b, c] = board
  switch (kind) {
    case 'edit':
      return same(a, 1 - alreadyServed(seed)) ? null : 2
    case 'cash':
      return changeTotal(board) === tender(seed) - mealPrice ? null : 1
    case 'serve':
      if (!a.includes(0) || !c.includes(2)) return 0
      if (!same(b, 1)) return 1
      return same(a, 0, 3) && same(c, 2, 3) ? null : 2
    case 'sort':
      if (!same(a, 2)) return 0
      if (!same(b, 0)) return 1
      return same(c, 1) ? null : 2
    case 'print':
      if (!same(a, 0)) return 2
      if (!same(b, 2)) return 1
      return same(c, 4) ? null : 0
    case 'time':
      if (!same(a, 6 - leadMinutes(seed) / 30)) return 1
      return same(b, 12 - leadMinutes(seed) / 30) ? null : 2
  }
}
export const proofCount = (kind: Kind) => (kind === 'time' ? 4 : 3)
