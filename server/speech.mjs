import { z } from 'zod'
import { homeopsPython } from './homeops.mjs'
import { speechLibrary } from './speech-library.mjs'

const voices = ['nise', 'kohaku', 'mao']
const clipRequest = z.strictObject({
  id: z.string().regex(/^[0-9a-f]{64}$/),
  voice: z.enum(voices).optional(),
  speed: z.union([z.literal(1), z.literal(0.8)]).default(1),
})
const version = z.object({
  engine: z.string().min(1).max(48),
  version: z.string().min(1).max(48),
  style: z.int().nonnegative(),
})
const models = z.record(z.enum(voices), version)
const failure = (status, error) => ({ status, body: { error } })
const offline = () => Error('范读服务暂不可用')
const maxSize = 48 * 1024 * 1024

function python(args, body, timeout, max) {
  return new Promise((resolve, reject) => {
    const child = homeopsPython('./aivis.py', args)
    const parts = []
    let length = 0
    const timer = setTimeout(fail, timeout)
    function fail() {
      clearTimeout(timer)
      if (child.exitCode === null) child.kill()
      reject(offline())
    }
    child.once('error', fail)
    child.stdin.once('error', fail)
    child.stdout.on('error', fail)
    child.stdout.on('data', (chunk) => {
      length += chunk.length
      if (length > max) return fail()
      parts.push(chunk)
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      if (code !== 0) return reject(offline())
      resolve(Buffer.concat(parts))
    })
    child.stdin.end(body ? JSON.stringify(body) : undefined)
  })
}

export async function discoverSpeech() {
  const result = await python(['--versions'], null, 6000, 8192)
  return models.parse(JSON.parse(result.toString('utf8')))
}
async function render(input) {
  const raw = await python([], input, 180000, maxSize + 1)
  if (raw[0] !== 72 && raw[0] !== 77) throw offline()
  return { body: raw.subarray(1), cached: raw[0] === 72 }
}

export function createSpeechService({
  library = speechLibrary(),
  discover = discoverSpeech,
  synthesize = render,
} = {}) {
  // One queued render per unique request, six total including the active job.
  // A disconnected phone can retrieve its completed sentences on the next tap.
  const pending = new Map()
  let tail = Promise.resolve(),
    nextCheck = 0,
    release
  async function run(entry, voice, speed) {
    if (Date.now() >= nextCheck) {
      try {
        release = await discover()
        nextCheck = Date.now() + 300000
      } catch {
        release = null
        nextCheck = Date.now() + 15000
      }
    }
    const { body, cached } = await synthesize({
      id: entry.id,
      text: entry.text,
      spoken: entry.spoken,
      speed,
      voice,
      model: release?.[voice] ?? null,
    })
    if (
      !Buffer.isBuffer(body) ||
      body.length <= 44 ||
      body.length > maxSize ||
      body.toString('ascii', 0, 4) !== 'RIFF' ||
      body.toString('ascii', 8, 12) !== 'WAVE'
    )
      throw offline()
    return { status: 200, body, cached }
  }
  async function handle({ method, body, authorization }) {
    if (method !== 'POST') return failure(405, 'method')
    const parsed = clipRequest.safeParse(body)
    if (!parsed.success || authorization !== undefined) return failure(400, 'invalid')
    const { id, speed } = parsed.data
    const entry = library.get(id)
    if (!entry) return failure(404, 'clip')
    const voice = parsed.data.voice ?? entry.voice
    const key = [id, voice, speed].join('/')
    if (pending.has(key)) return pending.get(key)
    if (pending.size >= 6) return failure(429, 'busy')
    const job = tail
      .then(() => run(entry, voice, speed))
      .catch(() => failure(503, 'speech'))
      .finally(() => pending.delete(key))
    pending.set(key, job)
    tail = job.then(() => {})
    return job
  }
  return { handle }
}
