import { writeFileSync } from 'node:fs'
import { kana, listeningPairs } from '../src/data/kana'
import { kanaExamples } from '../src/data/kana-scenes'
import { toKatakana } from 'wanakana'

const entries: Record<string, string> = {}
for (const { glyph, sound, use, near } of kana) {
  const { word, sentence } = kanaExamples.get(glyph)!
  const valid = /^[ァ-ヺー]/.test(glyph) ? /^[ァ-ヺー]+$/ : /^[ぁ-ゖー]+$/
  if (
    !valid.test(word) ||
    !word.includes(glyph) ||
    !sentence.includes(word) ||
    !use.startsWith(sentence + '｜')
  ) {
    throw new Error('练习字和示例不符 ' + glyph)
  }
  entries[sound] = toKatakana(sound)
  entries[sentence] = sentence
  if (near.length === 2) entries[near] = toKatakana(near)
}
for (const [a, b] of listeningPairs) {
  entries[a] = toKatakana(a)
  entries[b] = toKatakana(b)
}
// Prefer the established pronunciation when a beginner's phonetic spelling changes
// Open JTalk's segmentation. The key stays identical to the learner-facing line.
Object.assign(entries, {
  とけいを合わせる: '時計を合わせる',
  ぞうの鼻は長い: '象の鼻は長い',
  ぼうしをかぶる: '帽子をかぶる',
  きゅうりを切る: 'キューリを切る',
  ひょうが降った: 'ひょーが降った',
  みょうがを刻む: 'ミョーガを刻む',
  '「せかいぢゅう」とも書けます': 'セカイジューとも書けます',
  '読み札「セカイヂュウ」': 'よみふだ、セカイジュー',
  '読み札「ボンヂョウチン」': 'よみふだ、ボンジョーチン',
  '次の停留所は「ビョウイン前」': '次の停留所は病院前',
  びょういん: '病院',
  びよういん: '美容院',
  いっぽう: '一方',
})
writeFileSync('content/voice-kana.json', JSON.stringify(entries, null, 1) + '\n')
console.log(Object.keys(entries).length, 'kana sounds and phrases')
