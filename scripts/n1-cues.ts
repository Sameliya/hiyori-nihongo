import { writeFileSync } from 'node:fs'
import { parseExam } from './parse'
import { spokenOptions } from '../src/lib/course'
import { shuffle } from '../src/lib/exam'

// The fixed order of the sound-only options lives with the timed track.
// A free practice sitting still shuffles all questions independently.
const orderSeed = 349878
const cues: Record<string, { text: string; speed: number; pitch: number }> = {}
const say = (s: string) => {
  cues[s] = { text: s, speed: 0.96, pitch: -3 }
  return { audio: s, pack: 'cue' }
}
const word = (s: string) => ({ audio: s, pack: 'examN1' })
const pause = (fixed: number) => ({ fixed })
const words = [
  'いち',
  'に',
  'さん',
  'よん',
  'ご',
  'ろく',
  'なな',
  'はち',
  'きゅう',
  'じゅう',
  'じゅういち',
]
const prompts: Record<string, string> = {
  任务理解:
    '問題いち。会話の前に、質問を読み上げます。行動の順番や担当する人に注意して、次に何をするかを選んでください。',
  要点理解:
    '問題に。質問の後、選択肢に目を通す時間があります。話の中で、判断の決め手になったことを聞き取ってください。',
  概要理解:
    '問題さん。先に話を聞き、そのあとで質問と四つの選択肢を聞きます。話し手の意見や、話全体の要点に気を付けてください。',
  即时应答:
    '問題よん。発話に続けて、三つの返事を読み上げます。相手が何を伝えたいのか考えて、最も自然な返事を選んでください。',
  综合理解:
    '問題ご。長めの会話を聞きます。条件や、それぞれの人の意見が途中で変わることもあります。必要に応じて、メモを取ってください。',
}
const counts: Record<string, number> = {}
const start =
  'これから、日和日本語の聴解練習を始めます。音声は一度だけ流れます。答えは画面上で一つずつ選んでください。'
const end = '以上で、聴解の問題はすべて終わりました。最後に、解答の番号を確かめてください。'
const paper = parseExam('N1')
const items = paper.flatMap((q, i) => {
  if (q.bank !== '听力') return []
  const n = i + 1
  const number = counts[q.type] ?? 0
  counts[q.type] = number + 1
  const early = ['任务理解', '要点理解'].includes(q.type)
  const instant = q.type === '即时应答'
  const order = shuffle(q.answers.length, orderSeed + i)
  const parts = []
  if (n === 72) parts.push(pause(1.2), say(start), pause(2))
  if (number === 0) parts.push(say(prompts[q.type]), pause(2.2))
  if (n === 100)
    parts.push(
      say(
        'にばん。この会話には、質問が二つあります。男性と女性が、それぞれどの講座を選ぶか、聞いてください。',
      ),
      pause(1.5),
    )
  else if (n !== 101) parts.push(say(words[number] + 'ばん。'), pause(1.15))
  if (early) parts.push(word(q.prompt), { reading: q.type === '要点理解' ? 19 : 12 })
  if (n === 99 || n === 100) parts.push({ reading: 21 })
  if (n !== 101)
    for (const line of q.material.split('\n')) parts.push(word(line), pause(instant ? 1 : 0.54))
  if (n > 99) parts.push(say('質問' + (n === 100 ? 'いち' : 'に') + '。'), pause(0.5))
  if (!instant) parts.push(pause(1.4), word(q.prompt))
  if (spokenOptions(q)) {
    for (const [j, k] of order.entries()) {
      parts.push(pause(j ? 1.3 : 0.9), say(words[j] + '。'), pause(0.35), word(q.answers[k]))
    }
  }
  const response = instant ? 10 : q.type === '综合理解' ? 40 : q.type === '概要理解' ? 32 : 24
  parts.push({ response })
  return [{ number: n, type: q.type, parts, order }]
})
const closing = say(end)
const check = 'おはようございます。音の大きさを確かめてください。準備ができたら、始めましょう。'
say(check)
writeFileSync('content/voice-cue.json', JSON.stringify(cues, null, 2) + '\n')
writeFileSync('.scratch/n1-schedule.json', JSON.stringify({ items, closing, orderSeed, check }))
console.log('N1 listening cues', Object.keys(cues).length, 'items', items.length)
