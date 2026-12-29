import { readRecord } from '../lib/domains'
import { resume, sessionKey } from '../adventure/session'
import type { Profile } from '../lib/profile'
import type { Actor } from '../cast/CastFace'
import { companions, errands, type Bonds, type Journey, type Memory, type Side } from './schema'

type Diary = Pick<Profile, 'drafts' | 'bonds' | 'domains'>
type Help = readonly [actor: Actor, step: 1 | 2, left: string, right: string]
// Fork values are persisted as the original labels, independently of display
// order. An absent, renamed or partial decision must not create a relationship.
export const choices: Record<number, Help> = {
  1: ['rin', 1, '听林的留言', '听田中的留言'],
  2: ['rin', 1, '林', '店员'],
  3: ['rin', 1, '收好信封', '整理哥哥的包'],
  4: ['haru', 1, '去院子打灯', '留在门厅挂照片'],
  6: ['tanaka', 1, '给邻居留条', '给码头回话'],
  8: ['chiyo', 2, '贴好鸟邮票', '替大家投信'],
  9: ['chiyo', 2, '给照片印题签', '替林圈条小路'],
  11: ['tanaka', 2, '回信给老师', '邀请哥哥同行'],
  13: ['haru', 2, '给画像题字', '摆拍一张合照'],
  15: ['rin', 2, '写在照片背面', '分装礼物和信'],
  23: ['tanaka', 1, '替林开口请求', '陪同学找出错字'],
  26: ['haru', 1, '盖爪印画流程', '教林当解说员'],
  32: ['chiyo', 1, '补写步行时间', '圈出能歇脚的地方'],
  44: ['chiyo', 1, '给画添一句话', '把画系在伞柄上'],
  46: ['rin', 1, '帮林理清行程', '帮站务员换公告'],
  55: ['haru', 1, '跟林查鞋印', '跟小晴走一趟'],
  62: ['rin', 2, '给相机包做标记', '替林看发帖草稿'],
  74: ['rin', 1, '帮林留计时栏', '给学徒排工序'],
  79: ['chiyo', 2, '贴封条', '回借盒信'],
  83: ['tanaka', 2, '给编辑夹便条', '给村史馆编索引'],
  94: ['tanaka', 1, '去分稿桌装信封', '去展板前裁刻度'],
  96: ['haru', 1, '排一段无声短剧', '替摄影师摆镜头'],
  100: ['rin', 1, '坐里边整理纸条', '坐外边试着借书'],
}
const days = Object.keys(choices).map(Number)
const validTime = (n: number) => Number.isSafeInteger(n) && n >= 0
export function remembered(entry: Journey | undefined, day: number) {
  return entry?.memories.find((m) => m.day === day)?.side
}
function trace(p: Diary, day: number): [Actor, Memory] | undefined {
  const stop = { day, steps: 4 as const, title: '', task: '' }
  const raw = readRecord(p, sessionKey(stop))
  if (!raw) return
  const { firstRun, firstAt } = resume(stop, raw, 0)
  if (!firstRun) return
  const [actor, step, a, b] = choices[day]
  const branch = firstRun[step].last
  if (branch !== a && branch !== b) return
  const side = branch === a ? 0 : 1
  // The two original registration cards live at the same stop. A replay must
  // never overwrite who received the first one, or award both introductions.
  if (day === 1 && firstRun[2].last !== (side === 0 ? '留学生' : '日语老师')) return
  if (day === 2 && !['黑伞', '白伞'].includes(firstRun[0].last!)) return
  return [
    day === 1 && side === 1 ? 'tanaka' : actor,
    { day, side, ...(firstAt !== undefined ? { firstAt } : {}) },
  ]
}

// Pure projection for old saves and the library view. Preserve object identity
// when nothing is newly earned, including an empty profile without this field.
export function readBonds(p: Diary, now: number): Bonds | undefined {
  const original = p.bonds
  if (!validTime(now)) return original
  const seen = new Set(companions.flatMap((actor) => original?.[actor]?.memories.map((m) => m.day) ?? []))
  let book = original
  for (const day of days) {
    if (seen.has(day)) continue
    const record = trace(p, day)
    if (!record) continue
    const [actor, visit] = record
    const entry = book?.[actor]
    const memories = [...(entry?.memories ?? []), visit].sort((a, b) => a.day - b.day)
    let gift = entry?.gift
    if (!gift) {
      const [early, late] = errands[actor].map((d) => memories.find((m) => m.day === d))
      if (early && late) {
        const recent =
          entry && original?.[actor]?.memories.some((m) => errands[actor].includes(m.day))
            ? visit
            : (early.firstAt ?? 0) > (late.firstAt ?? 0)
              ? early
              : late
        gift = { station: recent.day, earned: recent.firstAt ?? now }
      }
    }
    if (!book) book = { version: 1 }
    else if (book === original) book = { ...original }
    book[actor] = { memories, ...(gift ? { gift } : {}) }
  }
  return book
}
export function reconcileBonds(p: Profile, now: number) {
  const book = readBonds(p, now)
  if (book === p.bonds) return false
  p.bonds = book
  return true
}

// Each seal needs a different physical pair. Keys are stable even if the tray
// is shuffled. No side story touches scores, encounters, cards or attempts.
export const seals: Record<Actor, readonly [string, string]> = {
  rin: ['切符', '地図'],
  haru: ['帽子', '手に'],
  tanaka: ['今晩', '明日'],
  chiyo: ['川のそば', '坂がない'],
}
export type GiftMove = { kind: 'open'; order: string[] } | { kind: 'reply'; side: Side }
export function moveGift(p: Profile, actor: Actor, action: GiftMove, now: number) {
  if (!validTime(now) || !companions.includes(actor)) return false
  const book = readBonds(p, now)
  const entry = book?.[actor],
    gift = entry?.gift
  if (!book || !entry || !gift) return false
  if (action.kind === 'open') {
    if (
      gift.opened !== undefined ||
      action.order.length !== 2 ||
      seals[actor].some((line, i) => line !== action.order[i])
    )
      return false
  } else if (
    action.kind !== 'reply' ||
    gift.opened === undefined ||
    gift.reply !== undefined ||
    ![0, 1].includes(action.side)
  )
    return false
  const next = action.kind === 'open' ? { ...gift, opened: now } : { ...gift, reply: action.side }
  p.bonds = { ...book, [actor]: { ...entry, gift: next } }
  return true
}
