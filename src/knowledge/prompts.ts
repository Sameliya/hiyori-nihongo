import type { Flash } from '../lib/profile'
import { reading } from '../postoffice/game'
import type { Tray } from '../typecase/types'

export type Prompt = {
  question: string
  answer: string
  why?: string
  choices?: string[]
  accepts?: (value: string) => boolean
}

// Keep the two skills distinct. The character prompt uses the previously
// seen sentence and pieces; the word prompt is only created after spelling.
export function glyphPrompt(tray: Tray, glyph: string): Prompt | undefined {
  const item = tray.sorts.find((s) => s.glyph === glyph)
  if (!item) return
  const { word } = item
  if (!word.term.includes(glyph) || !word.example.includes(word.term)) return
  const question = word.example.replace(word.term, word.term.replace(glyph, '□'))
  return {
    question,
    answer: glyph,
    why: word.term + '（' + word.reading + '） · ' + word.zh,
    choices: tray.sorts.map((s) => s.glyph),
    accepts: (value) => value === glyph,
  }
}

export function cardPrompt(c: Flash): Prompt {
  const basic = { question: c.front, answer: c.back }
  if (c.kind === '汉字' && c.id.startsWith('kanji:')) {
    const sep = c.audio.lastIndexOf('・')
    const term = c.audio.slice(0, sep)
    const kana = c.audio.slice(sep + 1)
    if (sep > 0 && kana && term.includes(c.id.split(':')[1])) {
      return {
        ...basic,
        question: '「' + term + '」整个词怎么读？',
        accepts: (v) => reading(v) === reading(kana),
      }
    }
  }
  if (
    c.kind === '单词' &&
    c.id.startsWith('word:') &&
    /[\p{Script=Han}々]/u.test(c.front) &&
    c.back.includes(' · ')
  ) {
    const [kana, meaning] = c.back.split('\n')[0].split(' · ')
    if (kana && meaning)
      return {
        ...basic,
        question: '「' + c.front + '」怎么读？\n' + meaning,
        accepts: (v) => reading(v) === reading(kana),
      }
  }
  return basic
}
