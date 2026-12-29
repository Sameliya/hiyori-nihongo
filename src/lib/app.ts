import { createContext, useContext } from 'react'
import { type Profile, type Change, type Commit, type Item, type Cue } from './profile'
import { type Word } from './course'

export type Panel =
  | '词典'
  | '语法'
  | '收藏'
  | '错题'
  | '笔记'
  | '设置'
  | '伴学'
  | '工具'
  | '成长'
  | '发音'
  | '存档'
  | '离线'
  | '成就'
  | '见闻'
export type Popup = { panel: Panel; query?: string; source?: string; day?: number }
export const isStudyAid = (panel: Panel) =>
  panel === '词典' || panel === '伴学' || panel === '语法' || panel === '发音'
export type Save = (entry: Omit<Item, 'at' | 'fav' | 'tags'>, review?: Cue) => void
export type App = {
  p: Profile
  committed: Profile
  commit: Commit
  confirm: (change: Change) => Promise<boolean>
  replace: (s: Profile, expectedRevision?: number) => Promise<boolean>
  go: (target: string) => void
  open: (panel: Panel, query?: string, source?: string, day?: number) => void
  close: () => void
  save: Save
  bookmark: (w: Word) => void
  draft: (key: string, value: string) => void
  locked: boolean
  assessment?: { name: string; route: string }
  ready: boolean
}
export const AppContext = createContext<App | null>(null)
export function useApp() {
  return useContext(AppContext)!
}
export function cx(...args: (string | false | undefined | null)[]) {
  return args.filter(Boolean).join(' ')
}
export const dayPath = (d: number, step = 0) => 'lesson/' + d + '/' + step
export function shorten(s: string, limit: number) {
  return s.length <= limit ? s : s.slice(0, limit) + '…'
}
export function mmss(milliseconds: number) {
  const sec = Math.ceil(Math.max(0, milliseconds) / 1000)
  return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0')
}
