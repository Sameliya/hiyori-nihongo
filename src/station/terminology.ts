import { directory } from '../lib/resources'
import { lessons, dayLabel } from '../lib/course'
import { chapterFor, chapters } from '../story/chapters'
import { stopFor } from '../adventure/route'

// Keep names of stories and lesson manuscripts intact. The chapter, station
// and action in navigational UI always come from this same lookup.
export const stationLabel = dayLabel
export const stationTitle = (day: number) => {
  if (day === 0) return '五十音'
  const entry = directory[day - 1]
  return (
    entry?.topic ??
    lessons[day - 1]?.station?.topic ??
    (day === 1 ? '自我介绍' : (entry?.title ?? lessons[day - 1]?.title ?? stationLabel(day)))
  )
}
export const stationPlace = (day: number) => {
  const chapter = chapterFor(day)
  return chapter.id === 'aomori' ? '青森' : (chapter.place.split('·').at(-1) ?? chapter.place)
}
export const chapterLabel = (day: number) =>
  '第 ' + (chapters.indexOf(chapterFor(day)) + 1) + ' 章 ' + stationPlace(day)
// Keep the original task identifiers intact for old saves and lookup.
const actions: Readonly<Record<number, string>> = {
  1: '送回车票',
  2: '取回雨伞',
  3: '分好船票',
  4: '标出猫的位置',
  5: '约好碰面地点',
  6: '定好闹钟',
  7: '核对点单',
  10: '补写日记',
  11: '约好时间',
  12: '改签车票',
  13: '找接站的人',
  14: '选拍照位置',
  15: '拍最后一张',
  16: '报修窗锁',
  18: '收好票根',
  21: '收拾球袋',
  22: '写感谢卡',
  24: '改日程',
  25: '选雨天路线',
  26: '帮忙取票',
  28: '填报名单',
  29: '安排向导',
  32: '选散步路线',
  33: '找回合照',
  35: '带老师入场',
  40: '排咖啡店班次',
  42: '晾好染布',
  44: '还伞',
  46: '更新站牌',
  51: '画出长椅',
  57: '寄出伞面照片',
  58: '剪字幕',
  61: '补画路线',
  63: '修改印单',
  68: '修改还车单',
  70: '装裱照片',
  78: '填试航卡',
  81: '标出声音',
  84: '安排接力',
  87: '还原钟面',
  89: '挑选活字',
  90: '标注日期',
  91: '帮观众选座',
  93: '修改回访单',
  98: '摆好桌子',
  100: '试填提示表',
}
export const taskLabel = (day: number) => actions[day] ?? stopFor(day)?.task ?? '开始委托'
export const stepLabels = ['学', '练', '测'] as const

// Keep the original text available as a search term and saved filter value.
export const lessonHeadings: Record<string, string> = {
  描述性质: '事物的特征',
  看懂邮筒上的字: '邮筒上的字',
  读懂名札: '活动名牌',
}
