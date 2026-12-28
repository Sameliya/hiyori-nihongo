import { writeFileSync } from 'node:fs'
import { roles } from '../src/lib/tutor'
import { errands } from '../src/data/errands'

const script = Object.fromEntries(
  roles.flatMap((r, i) =>
    [r.hello, ...r.follow].map((text) => [text, { text, pitch: [-1, -4, -3, 0][i], speed: 0.95 }]),
  ),
)
writeFileSync('content/voice-talk.json', JSON.stringify(script, null, 2) + '\n')

const audio = Object.fromEntries(
  errands.flatMap((e, i) =>
    [e.text, e.reply].map((s) => [
      s,
      { text: s.replaceAll('五分ほど', 'ごふんほど'), speed: 0.87 + 0.04 * i, pitch: -2 },
    ]),
  ),
)
writeFileSync('content/voice-travel.json', JSON.stringify(audio, null, 2) + '\n')
