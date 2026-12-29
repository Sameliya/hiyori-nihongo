// One repeatable, speaker-free mobile gate, including on Windows. Native
// audio, real microphones, desktop views and device tests are out of scope.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
assert(process.env.npm_execpath, 'Use npm run check:phone')
const env = { ...process.env, HIYORI_MOBILE: '1', HIYORI_QUIET: '1', HIYORI_NO_OPEN: '1' }
console.log('Mobile UI only · media events simulated · microphone and audio output disabled')
for (const name of ['check', 'test:webkit']) {
  const child = spawn(process.execPath, [process.env.npm_execpath, 'run', name], {
    env,
    stdio: 'inherit',
    windowsHide: true,
  })
  const [code] = await once(child, 'exit')
  if (code !== 0) process.exit(code ?? 1)
}
