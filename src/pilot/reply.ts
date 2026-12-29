import { enqueue, type Cue, type Profile } from '../lib/profile'
import { slips } from './slips'
import { clearedAt, week } from './transfer'

// After reading a new note, reverse roles. The recall card asks for a spoken
// reply with no answer choices. Its model utterance is an existing course key.
const replies = [
  ['在交流会上轮到你了。告诉大家你是留学生。', '私は留学生です。'],
  ['店员手里举着一把伞，问是不是你的。告诉店员，那是你妈妈的。', 'いいえ、それは母のです。'],
  ['对方问地图是不是你哥哥的。纠正一下，地图是你的。', 'いいえ、地図は私のです。'],
  ['有人问猫在哪儿。告诉他，猫在桌子底下。', '机の下に猫がいます。'],
  ['同伴想坐电车。告诉他你今天坐巴士去机场。', '今日はバスで空港へ行きます。'],
  ['同屋的人问你明天几点起床。答复他，七点半。', '明日は七時半に起きます。'],
  ['你在屋台坐下了。先点一碗拉面。', 'ラーメンを一つください。'],
  ['告诉朋友你在哪儿写明信片。地点是海边的咖啡馆。', '海の近くの喫茶店ではがきを書きます。'],
  ['旅舍柜台问你想住什么样的房间。请对方给你一间安静的。', '静かな部屋をお願いします。'],
  ['有人问起昨天的行程。告诉他，昨天没去海边。', '昨日は海に行きませんでした。'],
  [
    '朋友邀你今晚喝茶。婉拒今晚的邀请，再问明天怎么样。',
    'すみません、今晩はちょっと。明日はどうですか。',
  ],
] as const

export function replyCue(day: number): Cue {
  const [front, back] = replies[day - 1]
  return { id: 'snapshot:reply:' + day, day, front, back, skill: '口语', kind: '摘抄', audio: back }
}

export function keepReply(p: Profile, day: number, expected: number, at = Date.now()) {
  const row = p.transfer?.[day]
  const finished = clearedAt(p, day)
  if (
    !row?.first ||
    !finished ||
    row.shown < finished + week ||
    row.first.at !== expected ||
    !slips.some((s) => s.day === day) ||
    at < expected
  )
    return false
  const cue = replyCue(day)
  // Existing FSRS memory belongs to the learner. A second tap cannot reset it.
  enqueue(p, cue, at)
  return true
}
