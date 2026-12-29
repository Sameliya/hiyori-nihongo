import type { Actor } from './CastFace'
import type { Session } from '../adventure/session'
import type { Profile } from '../lib/profile'
import { assistedEncounter } from '../encounter/engine'

// Short, physical reactions after a decision. Never identify who's speaking
// before the player has listened (the ticket and umbrella puzzles depend on it).
const arrivals: Record<number, [Actor, string, Actor, string]> = {
  1: ['haru', '小晴绕过行李箱，叼来一张车票。', 'rin', '林在票根边上添了两个人的名字。'],
  2: ['rin', '林一直站在玄关，鞋尖快被雨淋湿了。', 'haru', '小晴往后退了两步，甩甩耳朵上的水。'],
  3: ['rin', '林从口袋里掏出两个信封。', 'rin', '林把地图摊在膝上，给你留了一半。'],
  4: ['haru', '小晴跑过门厅，在椅子前打了个转。', 'rin', '“差点把照片里的猫也画上去了。”'],
  5: ['rin', '林在站台上反复对着两张时刻表。', 'rin', '林把便当抱在怀里，招呼哥哥上车。'],
  6: ['tanaka', '田中老师把明早的船票放到闹钟底下。', 'tanaka', '“好了，可以安心睡了。”'],
  7: ['rin', '灶上水开了，林还在对着点单纸数碗。', 'rin', '林把笔递给你。“下一桌你来？”'],
  8: ['rin', '林拧开钢笔，往明信片背面试了个小点。', 'rin', '林寄出两张明信片，手指上还沾着一点胶。'],
  9: ['chiyo', '千代听见拉门声，从柜台里探出头来。', 'chiyo', '“给你们留了钥匙。进门当心台阶。”'],
  10: ['chiyo', '千代放下茶壶，翻到本子上被雨打湿的那页。', 'rin', '林给这页日记补上了日期。'],
  11: ['chiyo', '千代把两张便条推了过来。', 'chiyo', '千代把两张纸夹进不同的页角。“这下不会弄混了。”'],
}
export const greeting = (day: number, done: boolean) => {
  const a = arrivals[day]
  return a ? { actor: done ? a[2] : a[0], text: done ? a[3] : a[1] } : null
}
export function firstMark(p: Pick<Profile, 'encounters' | 'drafts'>, day: number, s: Session) {
  const first = s.firstRun
  if (!first || first.length !== 4 || day < 1 || day > 11) return null
  const reread = first.some((a) => a.hint || a.transcript)
  const changed = first.some((a) => a.misses >= 2) || assistedEncounter(p, day)
  const repeat = first.some((a) => a.plays > 1 || a.voices?.some((n) => n > 1))
  if (changed) return '核对过线索'
  if (first.some((a) => a.misses)) return '订正后完成'
  if (reread) return '借助原文或提示'
  // A missing legacy play counter doesn't establish independent listening.
  // At the platform both passengers AND the later voicemail are required.
  if (!first[0].plays || (day === 1 && (!first[0].voices?.every((n) => n > 0) || !first[2].plays)))
    return '走完剧情'
  return repeat ? '重听后完成' : '独立完成'
}
