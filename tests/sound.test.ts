import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initCatalog } from '../src/lib/resources'
import { fresh } from '../src/lib/profile'
import { backup, restore } from '../src/lib/storage'
import { quietStart, soundSchema } from '../src/sound/schema'
import { allowed, bedFor, beds, effects, type Rule } from '../src/sound/score'
import {
  enableSound,
  feedback,
  level,
  mute,
  pageHidden,
  resetSound,
  syncSound,
  sceneChanged,
  vibration,
  voiceActivity,
} from '../src/sound/mix'

const view = (page = 'journal', day = 1, blocked = false): Rule => ({ page, day, blocked })
test('试卷、录音、词卡和限时状态保持安静，环境音只适用于完成配音的地点', () => {
  for (const name of ['exam', 'review', 'study', 'tools', 'today', 'transfer', 'lesson', 'voice', '']) {
    assert.equal(allowed(view(name)), false)
    assert.equal(bedFor('score', view(name)), null)
  }
  assert.equal(bedFor('place', view('adventure', 7)), 'hakata')
  assert.equal(bedFor('place', view('finale', 11)), 'unzen')
  assert.equal(bedFor('place', view('journal', 12)), null)
  assert.equal(bedFor('score', view('journal', 100)), 'postcard')
  assert.equal(bedFor('score', view('journal', 4, true)), null)
  assert.equal(bedFor('off', view()), null)
})

test('声音偏好可以随存档恢复，旧档保持安静，文件不能携带设备授权', async () => {
  const empty = fresh()
  assert.equal((await restore(await backup(empty, ''), '')).sound, undefined)
  const choice = soundSchema.parse({ mode: 'place', level: 0.46, touch: true, foley: true, chosen: true })
  const copy = await restore(await backup({ ...empty, sound: choice }, ''), '')
  assert.deepEqual(copy.sound, choice)
  assert.equal(quietStart.mode, 'off')
  assert.equal(quietStart.chosen, false)
  for (const fields of [
    { mode: 'radio' },
    { level: -0.1 },
    { level: 1.01 },
    { level: NaN },
    { level: Infinity },
    { foley: 1 },
    { touch: 1 },
    { chosen: 'true' },
    { unlocked: true },
    { playing: 'unzen' },
  ]) {
    assert.equal(soundSchema.safeParse({ ...choice, ...fields }).success, false)
  }
})

// File-free doubles only. No browser, media API, platform speaker or network is used.
test('经同意才加载，停读后从原位置继续，屏幕隐藏、换页和关闭会撤销陈旧回调', async () => {
  const fetches: string[] = [],
    starts: [string, number][] = [],
    stops: string[] = [],
    buzz: unknown[] = []
  let contextCount = 0,
    time = 0,
    pending: (() => void) | undefined,
    decodeGate: (() => void) | undefined
  const later = () => new Promise<void>((resolve) => setImmediate(resolve))
  const files = Object.fromEntries([...beds, ...effects].map((key) => [key, 'voice/' + key + '.mp3']))
  const catalog = { directory: [], tests: {}, travelRuby: {}, sound: { files } }
  const replacements: Record<string, unknown> = {
    document: { baseURI: 'http://127.0.0.1/', querySelector: () => ({ content: './catalog.json' }) },
    window: {
      setTimeout: (f: () => void) => {
        pending = f
        return 1
      },
      clearTimeout: () => {
        pending = undefined
      },
    },
    navigator: { vibrate: (x: unknown) => buzz.push(x), onLine: true },
    fetch: async (url: URL) => {
      if (url.pathname === '/catalog.json') return Response.json(catalog)
      const name = url.pathname.replace('/voice/', '').replace('.mp3', '')
      fetches.push(name)
      return new Response(name)
    },
    AudioContext: class {
      state = 'running'
      get currentTime() {
        return time
      }
      constructor() {
        contextCount++
      }
      createGain() {
        return {
          context: this,
          gain: {
            value: 0,
            cancelScheduledValues() {},
            setValueAtTime() {},
            setTargetAtTime() {},
            linearRampToValueAtTime() {},
          },
          disconnect() {},
          connect() {},
        }
      }
      createBufferSource() {
        return {
          buffer: { name: '', duration: 0 },
          onended: undefined as undefined | (() => void),
          connect: (gain: unknown) => gain,
          disconnect() {},
          start(_when = 0, offset = 0) {
            starts.push([this.buffer.name, offset])
          },
          stop() {
            stops.push(this.buffer.name)
            this.onended?.()
          },
        }
      }
      async decodeAudioData(raw: ArrayBuffer) {
        const name = new TextDecoder().decode(raw)
        if (name === 'unzen')
          await new Promise<void>((resolve) => {
            decodeGate = resolve
          })
        return { name, duration: 48 }
      }
      async resume() {
        this.state = 'running'
      }
      async suspend() {
        this.state = 'suspended'
      }
      async close() {
        this.state = 'closed'
      }
    },
  }
  const prior = Object.fromEntries(
    Object.keys(replacements).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  )
  for (const [key, value] of Object.entries(replacements))
    Object.defineProperty(globalThis, key, { configurable: true, value })
  try {
    await initCatalog()
    const gesture = { isTrusted: true }
    const saved = {
      ...quietStart,
      mode: 'place' as const,
      foley: true,
      touch: true,
      level: 0.61,
      chosen: true,
    }
    syncSound(saved)
    sceneChanged(view())
    assert.equal(await enableSound({ mode: 'score' }, { isTrusted: false }), false)
    pageHidden(true)
    assert.equal(await enableSound({ mode: 'score' }, gesture), false)
    pageHidden(false)
    feedback('arrival')
    assert.deepEqual(buzz, [])
    feedback('stamp')
    assert.equal(contextCount, 0)
    assert.deepEqual(fetches, [])
    await enableSound({ mode: 'score' }, gesture)
    await later()
    assert.deepEqual(starts, [['postcard', 0]])
    time = 12.5
    voiceActivity(true)
    feedback('stamp')
    assert.deepEqual(stops, ['postcard'])
    voiceActivity(false)
    assert(pending)
    voiceActivity(true)
    assert.equal(pending, undefined)
    voiceActivity(false)
    const fire = () => {
      const cb = pending as (() => void) | undefined
      assert(cb)
      cb()
    }
    fire()
    await later()
    assert.deepEqual(starts.at(-1), ['postcard', 12.5])
    assert.deepEqual(fetches, ['postcard'])
    level(0.53)
    await enableSound({ foley: true }, gesture)
    await later()
    vibration(true, gesture)
    sceneChanged(view('journal', 3))
    await later()
    assert.deepEqual(starts.at(-1), ['paper', 0])
    assert.deepEqual(buzz, [])
    feedback('check')
    feedback('stamp')
    await later()
    assert.deepEqual(starts.at(-1), ['stamp', 0])
    assert(!starts.some(([name]) => name === 'check'))
    assert.deepEqual(buzz, [10, 23])
    time = 53
    pageHidden(true)
    feedback('stamp')
    assert.deepEqual(buzz, [10, 23])
    pageHidden(false)
    await later()
    assert.deepEqual(starts.at(-1), ['postcard', 5])
    sceneChanged(view('exam', 3))
    const fixed = starts.length
    feedback('arrival')
    await later()
    assert.equal(starts.length, fixed)
    await enableSound({ mode: 'place' }, gesture)
    sceneChanged(view('journal', 8))
    await later()
    assert(decodeGate)
    resetSound(saved)
    decodeGate()
    await later()
    assert.equal(starts.length, fixed)
    assert(!starts.some(([name]) => name === 'unzen'))
    const count = fetches.length
    feedback('arrival')
    sceneChanged(view('journal', 1))
    pageHidden(false)
    await later()
    assert.equal(fetches.length, count)
    assert.equal(starts.length, fixed)
    assert.equal(contextCount, 1)
    assert.deepEqual(buzz, [10, 23])
    assert(await enableSound({ mode: saved.mode, foley: true }, gesture))
    await later()
    assert.equal(contextCount, 2)
    assert.deepEqual(starts.at(-1), ['hakata', 0])
    syncSound(saved)
    assert.notEqual(stops.at(-1), 'hakata')
    syncSound({ ...saved, mode: 'off', foley: false })
    assert.equal(stops.at(-1), 'hakata')
    const afterMute = starts.length
    syncSound(saved)
    sceneChanged(view('journal', 7))
    feedback('check')
    await later()
    assert.equal(starts.length, afterMute)
    assert.equal(contextCount, 2)
    vibration(false, gesture)
  } finally {
    mute()
    for (const [key, d] of Object.entries(prior)) {
      if (d) Object.defineProperty(globalThis, key, d)
      else Reflect.deleteProperty(globalThis, key)
    }
  }
})
