// For replies, answer indexes point into the authored (unshuffled) choices.
export type LetterTask = {
  kind: 'select' | 'pack' | 'order' // choose one / all that apply / put in order
  prompt: string // 操作要求
  choices: string[]
  answer: number[] // 0-based. pack ignores order. order uses each choice once.
  hint: string // 提示，不直接报答案
  why: string // 原话中的判断依据
}
export type Chapter = {
  id: string // English slug, also used by Blender and offline cache
  start: number
  end: number
  title: string // 自拟文学性短章名
  place: string // 封面上的来信地点，如 福冈·博多
  sender: string // 寄信人身份
  item: string // 可留存实物，短词
  intro: string // 中文故事起因
  culture: string // 地方人文习俗
  letter: string // 日文原信，依照本级别难度
  translation: string
  task: LetterTask
  reply: string // 成功后小结 / 人物后续，中文
  beats: string[] // 每课一个独特的故事片段，顺序对应 start 至 end
  callback?: number // 引用更早的一课的手帐（课号）
}
