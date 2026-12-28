import { rubySuffix, type Segment } from './japanese'
// Punctuation, topic markers and objects remain independently selectable.
// A conjugated stem and its auxiliary endings form a single dictionary target.
const endings = new Set([
  'ます',
  'ませ',
  'ませぬ',
  'ました',
  'ません',
  'ませんでした',
  'て',
  'で',
  'た',
  'だ',
  'ている',
  'でいる',
  'ていた',
  'でいた',
  'ています',
  'てください',
  'てしまう',
  'てしまっ',
  'でした',
  'なかっ',
  'なかった',
  'ない',
  'なく',
  'られる',
  'れる',
  'れ',
  'られ',
  'ず',
  'たい',
  'たく',
  'たかった',
  'ながら',
  'やすい',
  'にくい',
  'う',
  'よう',
  'せ',
  'させ',
  'させる',
  'ておく',
  'てい',
  'てくれ',
  'てき',
  'てくる',
  'てみ',
  'てみる',
])
const auxiliary = new Set([
  'い',
  'いる',
  'き',
  'くる',
  'おい',
  'おく',
  'み',
  'みる',
  'しまい',
  'しまう',
  'しまっ',
  'ください',
  'くれ',
  'もらっ',
])
export function readingGroups(input: Segment[]) {
  const result: Segment[] = []
  for (let i = 0; i < input.length; i++) {
    const [surface, yomi, base] = input[i]
    let word = surface,
      reading = yomi
    if (base && base !== surface && /[あ-ん]$/.test(base)) {
      for (let j = 0; j < 5 && i + 1 < input.length; j++) {
        const next = input[i + 1][0]
        const last = input[i][0]
        if (!(endings.has(next) || ((last.endsWith('て') || last.endsWith('で')) && auxiliary.has(next))))
          break
        if ((next === 'で' || next === 'だ') && j > 0 && last !== 'ん') break
        word += next
        if (reading) reading += input[i + 1][1] || next
        i++
      }
    }
    result.push([word, reading, base])
  }
  return result
}
type Part = { base: string; reading?: string }
export function rubyUnits(text: string, reading: string): Part[] {
  const [left, main, yomi, right] = rubySuffix(text, reading)
  const result: Part[] = []
  if (left) result.push({ base: left })
  // Keep compounds intact, but move internal okurigana out of the ruby (聞き書き).
  const runs = main.match(/[一-龯々]+|[^一-龯々]+/gu) || []
  const pattern = runs
    .map((r) => (/^[一-龯々]/.test(r) ? '(.+?)' : r.replace(/[.*+?^$\\{}()|[\]]/g, '\\$&')))
    .join('')
  const aligned =
    runs.length > 1 && runs.length <= 7 && /^[一-龯々ぁ-ゖ]+$/.test(main)
      ? new RegExp('^' + pattern + '$', 'u').exec(yomi)
      : null
  if (aligned) {
    let j = 1
    for (const run of runs)
      result.push(/[一-龯々]/.test(run) ? { base: run, reading: aligned[j++] } : { base: run })
  } else result.push({ base: main, reading: yomi })
  if (right) result.push({ base: right })
  return result
}

// Offsets are authored at sentence boundaries. Leave trailing quotation marks
// on the preceding line, and retain exactly the original characters for audio.
export function paragraphStarts(text: string, after: number[] = []) {
  const starts = new Set<number>()
  const breaks = new Set(after)
  let n = 0
  for (const hit of text.matchAll(/。[」』）]*/g)) {
    n++
    const offset = hit.index + hit[0].length
    if (breaks.has(n) && offset < text.length) starts.add(offset)
  }
  return starts
}
