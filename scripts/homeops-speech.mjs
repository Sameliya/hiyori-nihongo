// Pre-cache one selected station or a single clip. No arbitrary text mode.
import { parseArgs } from 'node:util'
import { openDatabase } from '../server/runtime.mjs'
import { createSpeechService } from '../server/speech.mjs'
import { speechLibrary } from '../server/speech-library.mjs'
const { values } = parseArgs({
  options: {
    day: { type: 'string' },
    id: { type: 'string' },
    kind: { type: 'string' },
    voice: { type: 'string' },
    speed: { type: 'string', default: '1.0' },
    apply: { type: 'boolean', default: false },
  },
})
const day = Number(values.day),
  speed = Number(values.speed)
if (
  (values.id === undefined) === (values.day === undefined) ||
  (values.day !== undefined && (!Number.isInteger(day) || day < 1 || day > 100)) ||
  (values.voice !== undefined && !['nise', 'kohaku', 'mao'].includes(values.voice)) ||
  ![1, 0.8].includes(speed)
)
  throw Error('请指定一个课件编号 --id 或一个站号 --day，语速用 1.0 或 0.8。')
const library = speechLibrary()
const chosen = [...library.values()].filter(
  (item) =>
    (values.id ? item.id === values.id : item.day === day) && (!values.kind || item.kind === values.kind),
)
if (!chosen.length) throw Error('没有符合条件的课内语音。')
const result = { selected: chosen.length, rendered: 0, cached: 0, failed: [], seconds: 0 }
if (!values.apply) {
  console.log(
    JSON.stringify({
      plan: chosen.map(({ day, id, kind, voice }) => ({
        day,
        id,
        kind,
        voice: values.voice || voice,
        speed,
      })),
    }),
  )
} else {
  const db = await openDatabase('homeops')
  await db.close()
  const service = createSpeechService({ library })
  for (const item of chosen) {
    const { status, body, cached } = await service.handle({
      method: 'POST',
      body: { id: item.id, voice: values.voice, speed },
    })
    if (status !== 200) {
      result.failed.push({ id: item.id, status })
      continue
    }
    result[cached ? 'cached' : 'rendered']++
    result.seconds += (body.length - 44) / 88200
  }
  result.seconds = Number(result.seconds.toFixed(3))
  console.log(JSON.stringify(result))
  if (result.failed.length) process.exitCode = 1
}
