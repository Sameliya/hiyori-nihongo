import { strict as assert } from 'node:assert'
import { spokenOptions } from '../src/lib/course'
import { recordingKeys } from '../src/lib/editions'
import { shuffle } from '../src/lib/exam'
import { parseExam } from './parse'

// Keep these seeds fixed once the numbered choices have been recorded.
const seeds: Record<string, number> = { N1B: 532270, N1C: 1736373 }
const sections = [
  ['任务理解', 5],
  ['要点理解', 6],
  ['概要理解', 5],
  ['即时应答', 11],
  ['综合理解', 3],
] as const
const kinds = sections.flatMap(([kind, n]) => Array<string>(n).fill(kind))

const id = process.argv[2]
const orderSeed = seeds[id]
assert(Number.isInteger(orderSeed), 'Specify N1B or N1C')
// This fragment is stored as listening.txt. Full-paper numbering starts at 72.
const paper = parseExam('listening', 'content/reserve/' + id)
assert.deepEqual(
  paper.map((q) => q.type),
  kinds,
)
assert.equal(new Set(paper.map((q) => q.material)).size, 29)
assert.equal(paper[28].material, paper[29].material)
assert.notEqual(paper[28].prompt, paper[29].prompt)

const items = paper.map((q, i) => {
  const { type, material, prompt, answers } = q
  const key = id + '-' + (i + 72)
  const reply = type === '即时应答'
  assert(q.bank === '听力' && material.split('\n').every((line) => line.trim()), key)
  assert.equal(answers.length, reply ? 3 : 4, key)
  assert.equal(new Set(answers).size, answers.length, key)
  if (reply) assert(prompt === 'どう答えますか。' && !material.includes('\n'), key)
  const order = shuffle(answers.length, orderSeed + 71 + i)
  const keys = recordingKeys({ ...q, id: key })
  return { key, text: { type, material, prompt, answers }, oral: spokenOptions(q), order, keys }
})

function balanced(orders: number[][]) {
  const counts = orders[0].map((_, slot) => orders.filter((order) => order[slot] === 0).length)
  assert(Math.max(...counts) - Math.min(...counts) <= 1, 'Unbalanced correct positions')
}
for (const [type] of sections) {
  balanced(items.filter((q) => q.text.type === type).map((q) => q.order))
}
balanced(items.filter((q) => q.order.length === 4).map((q) => q.order))
const positions = items.map(({ order }) => order.indexOf(0)).join('')
assert(!/(.)\1\1|(..)\2|(...)\3/.test(positions), 'Repeated answer pattern')
process.stdout.write(JSON.stringify({ orderSeed, items }))
