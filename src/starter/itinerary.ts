import { kana, kanaByGlyph } from '../data/kana'
import { shuffle } from '../lib/exam'

type Ticket = {
  kind: 'read' | 'spell'
  title: string
  intro: string
  glyphs: string[]
  bank: string[]
}

// Keep each card at five targets or fewer, including compact 320px screens.
// A contracted syllable (e.g. きゃ) is a single target, not two code points.
const row = (name: string) => kana.filter((item) => item.row === name).map((item) => item.glyph)

function group(title: string, intro: string, glyphs: string[]): Ticket {
  return { kind: 'read', title, intro, glyphs, bank: glyphs }
}
function spell(title: string, intro: string, word: string, spares = ''): Ticket {
  const glyphs = Array.from(word)
  return { kind: 'spell', title, intro, glyphs, bank: glyphs.concat(Array.from(spares)) }
}

const opening: Ticket[] = [
  group('あ 行元音', '点假名看口型，点喇叭听发音。', row('あ')),
  group('か 行清音', '在五个元音前加上 k，从 ka 读到 ko。', row('か')),
  spell('林的名牌', '林的名字用片假名写作「リン」，读 ri、n 两拍。', 'リン'),
  spell('田中老师的姓', '用平假名拼出 ta、na、ka 三拍。', 'たなか', 'け'),
  spell('点名时的回应', '点名时答「はい」。这里的「は」读 ha，和 i 各占一拍。', 'はい', 'か'),
  spell('礼貌的句尾', '「リンです。」就是“我是林”。句尾的「です」表示礼貌。', 'です', 'た'),
]

function readingCard(name: string): Ticket {
  const glyphs = row(name)
  const first = kanaByGlyph.get(glyphs[0])!
  const script = /^[ァ-ヺ]/u.test(first.glyph) ? '片假名' : '平假名'
  const intro =
    first.group === '拗音'
      ? '右下角的小字和前一个字合读一拍。'
      : first.group === '半浊音'
        ? '右上角有个小圆圈。双唇闭合，再轻轻放开。'
        : first.group === '浊音'
          ? '右上角的两点表示浊音。点字对照原来的清音。'
          : script === '片假名'
            ? '看字形，想一想同音的平假名。'
            : '每个字读一拍。点喇叭听发音。'
  return group(script + '（' + name + ' 行）', intro, glyphs)
}
function blends(heads: string[]) {
  return heads.flatMap((head) => [readingCard(head), readingCard(kanaByGlyph.get(head)!.pair)])
}

export const tickets: Ticket[][] = [
  opening,
  ['さ', 'た', 'な', 'は'].map(readingCard),
  [
    ...['ま', 'や', 'ら'].map(readingCard),
    group('平假名（わ、を、ん）', '「を」常作宾语助词。「ん」单独占一拍。', ['わ', 'を', 'ん']),
  ],
  ['ア', 'カ', 'サ', 'タ', 'ナ'].map(readingCard),
  [
    ...['ハ', 'マ', 'ヤ', 'ラ'].map(readingCard),
    group('片假名（ワ、ヲ、ン）', '留意「ン」最后一笔的方向。', ['ワ', 'ヲ', 'ン']),
  ],
  ['が', 'ざ', 'だ', 'ば', 'ぱ'].map(readingCard),
  ['ガ', 'ザ', 'ダ', 'バ', 'パ'].map(readingCard),
  [
    group('促音、长音和外来音', '小「っ」停一拍，长音符延长一拍。「ゔ」和「ヴ」用于拼写外来音。', [
      'っ',
      'ッ',
      'ー',
      'ゔ',
      'ヴ',
    ]),
    ...blends(['きゃ', 'しゃ', 'ちゃ']),
  ],
  blends(['にゃ', 'ひゃ', 'みゃ']),
  blends(['りゃ', 'ぎゃ', 'じゃ']),
  blends(['びゃ', 'ぴゃ', 'ぢゃ']),
]

export function label(glyph: string) {
  const kana = kanaByGlyph.get(glyph)!
  if (glyph === 'を' || glyph === 'ヲ') return 'wo（通常读 o）'
  if (['ゔ', 'ヴ', 'っ', 'ッ'].includes(glyph))
    return (/^[ァ-ヺ]/u.test(glyph) ? '片假名' : '平假名') + ' ' + kana.romaji
  return kana.romaji
}

// Persisted session seeds let a resumed device recover the exact prompts, even
// if display order is different from the order on the front of the ticket.
export function task(day: number, unit: number, seed: number) {
  const ticket = tickets[day][unit]
  const salt = seed + day * 1471 + unit * 103
  const order = shuffle(ticket.glyphs.length, salt)
  const answers = ticket.kind === 'spell' ? ticket.glyphs : order.map((i) => ticket.glyphs[i])
  const choices = shuffle(ticket.bank.length, salt + 41).map((i) => ticket.bank[i])
  return { ticket, answers, choices }
}
