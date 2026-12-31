import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { takeKey, type CastVoice } from '../../src/lib/speechKeys'
import { bucket } from '../../src/lib/shards'
import type { Page } from '@playwright/test'
import { test, expect } from '../observe'
import { listenForMP3 } from '../media'
import { liveService, type LocalRequest } from '../live-service.mjs'
import { readSources } from '../../scripts/parse'
import { wordId } from '../../src/lib/course'
import { planFor } from '../../content/station'

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 320, height: 568 },
  reducedMotion: 'reduce',
  screenshot: 'off',
})
const id = (key: string) => createHash('sha256').update(key).digest('hex')
const first = readSources().courses[0]
function packFor(key: string) {
  const index = readFileSync('dist/index.html', 'utf8')
  const path = index.match(/content="\.\/(data\/catalog-[a-f0-9]+\.json)"/)![1]
  const data = JSON.parse(readFileSync('dist/' + path, 'utf8'))
  const table = inflateSync(readFileSync('dist/' + data.voice.paths[bucket(key)]))
  return '/voice/a-' + JSON.parse(table.toString('utf8'))[key][0] + '.pack'
}
const missingMao = () => {
  const path = packFor(takeKey(first.speak[1], 0.8, 'mao'))
  return (current: string) => current === path
}

// A silent PCM fixture only supplies browser-readable WAV metadata. No
// source text, real device, HomeOps endpoint or active speaker is used.
function clip() {
  const body = Buffer.alloc(44 + 8820)
  body.write('RIFF')
  body.writeUInt32LE(body.length - 8, 4)
  body.write('WAVEfmt ', 8)
  body.writeUInt32LE(16, 16)
  body.writeUInt16LE(1, 20)
  body.writeUInt16LE(1, 22)
  body.writeUInt32LE(44100, 24)
  body.writeUInt32LE(88200, 28)
  body.writeUInt16LE(2, 32)
  body.writeUInt16LE(16, 34)
  body.write('data', 36)
  body.writeUInt32LE(body.length - 44, 40)
  return { status: 200, body, cached: true }
}

async function observeMedia(page: Page) {
  await page.evaluate(() => {
    if (Reflect.get(window, '__hiyoriTestMedia') !== 'simulated') throw Error('Requires simulated media')
    const play = HTMLMediaElement.prototype.play
    const rates: number[] = []
    Reflect.set(window, 'clipRates', rates)
    HTMLMediaElement.prototype.play = function () {
      rates.push(this.playbackRate)
      return play.call(this)
    }
  })
  return () => page.evaluate(() => Reflect.get(window, 'clipRates') as number[])
}

test('缺少对应语音包时按点选请求，慢速不叠加变速，重复点播和练习外的入口不传课文', async ({
  page,
  baseURL,
}) => {
  const sent: LocalRequest[] = []
  const expected = first.words.find((w) => planFor(1).words.includes(w.term))!
  const unavailable = new Set(
    [first.speak[1], takeKey(first.speak[1], 0.8, 'mao'), wordId(expected)].map(packFor),
  )
  const server = await liveService(
    baseURL!,
    (req) => {
      if (req.path === 'speech/clip') sent.push(req)
    },
    { speech: { handle: clip }, missingVoice: (path) => unavailable.has(path) },
  )
  try {
    await page.goto(server.url + '/#lesson/1/2')
    const panel = page.locator('.recorder').first()
    const voices = panel.getByLabel('范读音色')
    const speed = panel.getByLabel('范读语速')
    const listen = panel.getByRole('button', { name: '听范读', exact: true })
    await expect(voices).toHaveValue('')
    await expect(speed).toHaveValue('1')
    const rates = await observeMedia(page)
    expect(sent).toHaveLength(0)
    await listen.tap()
    await expect.poll(rates).toEqual([1])
    await expect(listen).toBeVisible()
    expect(sent[0].authorization).toBeUndefined()
    expect(sent[0].body).toEqual({ id: id(first.speak[1]), speed: 1 })
    await voices.selectOption('mao')
    await speed.selectOption('0.8')
    expect(sent).toHaveLength(1)
    await listen.tap()
    await expect.poll(rates).toEqual([1, 1])
    await expect(listen).toBeVisible()
    expect(sent[1].body).toEqual({ id: id(first.speak[1]), speed: 0.8, voice: 'mao' })
    await listen.tap()
    await expect.poll(rates).toEqual([1, 1, 1])
    expect(sent).toHaveLength(2)
    await page.goto(server.url + '/#lesson/1/0')
    await page.locator('.learn-list .word-card .sound').first().tap()
    await expect.poll(() => sent.length).toBe(3)
    expect(sent[2].body).toEqual({ id: id(wordId(expected)), speed: 1 })
    await expect.poll(rates).toEqual([1, 1, 1, 1])
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    await page.goto(server.url + '/#lesson/1/5')
    await expect(page.locator('.question-card')).toBeVisible()
    await expect(page.getByLabel('范读音色')).toHaveCount(0)
    await page.goto(server.url + '/#exam/N1')
    await page.getByRole('button', { name: '考前试音', exact: true }).tap()
    await expect.poll(rates).toEqual([1, 1, 1, 1, 1])
    expect(sent).toHaveLength(3)
  } finally {
    await server.close()
  }
})

test('范读服务暂不可用时保留已下载的原声，断网后不重发请求', async ({ page, context, baseURL }) => {
  let calls = 0
  const server = await liveService(
    baseURL!,
    (req) => {
      if (req.path === 'speech/clip') calls++
    },
    {
      speech: { handle: () => ({ status: 503, body: { error: 'speech' } }) },
      missingVoice: missingMao(),
    },
  )
  try {
    await page.goto(server.url + '/#lesson/1/2')
    const panel = page.locator('.recorder').first()
    await panel.getByLabel('范读音色').selectOption('mao')
    await panel.getByLabel('范读语速').selectOption('0.8')
    const listen = panel.getByRole('button', { name: '听范读', exact: true })
    const rates = await observeMedia(page)
    await listen.tap()
    await expect.poll(rates).toEqual([1])
    await expect(panel).toContainText('已改用默认范读')
    await expect(listen).toBeVisible()
    expect(calls).toBe(1)
    await context.setOffline(true)
    try {
      await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false)
      await listen.tap()
      await expect.poll(rates).toEqual([1, 1])
      expect(calls).toBe(1)
    } finally {
      await context.setOffline(false)
    }
  } finally {
    await server.close()
  }
})

test('同一地址重启服务，课件保留三种范读，只有开启内网服务才发送编号', async ({ page, baseURL }) => {
  const seen: LocalRequest[] = []
  const server = await liveService(
    baseURL!,
    (req) => {
      seen.push(req)
    },
    { speech: { handle: clip }, missingVoice: missingMao() },
  )
  try {
    const ready = async (count: number) => {
      const panel = page.locator('.recorder').first()
      await expect(panel).toBeVisible()
      await expect(panel.getByLabel('范读音色')).toHaveValue('')
      await expect(panel.getByLabel('范读音色').locator('option')).toHaveCount(4)
      // A page load is never a request for a voice.
      const calls = () => seen.filter((req) => req.path === 'speech/clip')
      expect(calls()).toHaveLength(count)
      await panel.getByLabel('范读音色').selectOption('mao')
      await panel.getByLabel('范读语速').selectOption('0.8')
      return { panel, calls }
    }
    const listen = async (before: number, after: number) => {
      const { panel, calls } = await ready(before)
      const rate = await observeMedia(page)
      const button = panel.getByRole('button', { name: '听范读', exact: true })
      await button.tap()
      await expect.poll(rate).toEqual([1])
      await expect(button).toBeVisible()
      await expect.poll(() => calls().length).toBe(after)
    }
    server.service.capabilities = 'pilot,cloud'
    await page.goto(server.url + '/#lesson/1/2')
    await listen(0, 0)
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    server.service.capabilities = 'pilot,cloud,speech'
    await page.reload()
    await listen(0, 1)
    server.service.capabilities = 'pilot,cloud'
    await page.reload()
    await listen(1, 1)
    expect(seen.filter((req) => req.path === 'speech/clip')[0].body).toEqual({
      id: id(first.speak[1]),
      voice: 'mao',
      speed: 0.8,
    })
  } finally {
    await server.close()
  }
})

test('第 99 站长文优先取同版 MP3，保存后不必等待大段 WAV', async ({ page, context, baseURL }) => {
  const sent: LocalRequest[] = []
  const server = await liveService(
    baseURL!,
    (req) => {
      if (req.path === 'speech/clip') sent.push(req)
    },
    { speech: { handle: clip } },
  )
  try {
    await page.goto(server.url + '/#lesson/99/3')
    const listen = page.getByRole('button', { name: '听全文', exact: true })
    await expect(listen).toBeVisible()
    await listenForMP3(page, listen)
    await expect(listen).toBeVisible()
    expect(sent).toHaveLength(0)
    await context.setOffline(true)
    try {
      await listenForMP3(page, listen)
      expect(sent).toHaveLength(0)
    } finally {
      await context.setOffline(false)
    }
  } finally {
    await server.close()
  }
})

test('同一句的三种声音和两档语速都读取已交付的录音，无需再次合成', async ({ page, baseURL }) => {
  test.setTimeout(60000)
  let calls = 0
  const server = await liveService(
    baseURL!,
    (req) => {
      if (req.path === 'speech/clip') calls++
    },
    { speech: { handle: clip } },
  )
  try {
    await page.goto(server.url + '/#lesson/1/2')
    const recorder = page.locator('.recorder').first()
    const play = recorder.getByRole('button', { name: '听范读', exact: true })
    await expect(play).toBeVisible()
    const rates = await observeMedia(page)
    await page.evaluate(() => {
      const seen: string[] = []
      Reflect.set(window, 'takeHashes', seen)
      const create = URL.createObjectURL.bind(URL)
      URL.createObjectURL = (input) => {
        if (input instanceof Blob && input.type === 'audio/mpeg') {
          void input
            .arrayBuffer()
            .then((b) => crypto.subtle.digest('SHA-256', b))
            .then((bytes) => {
              seen.push(
                Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join(''),
              )
            })
        }
        return create(input)
      }
    })
    const manifest = (v: string) =>
      JSON.parse(readFileSync('public/aivis-voice/' + v + '/manifest.json', 'utf8')).clips
    const base = manifest('course1')[first.speak[1]]
    const takes = manifest('shadow')
    const standard: CastVoice = base.parts[0].voice
    const expected: string[] = []
    for (const voice of ['nise', 'kohaku', 'mao'] as const) {
      for (const speed of [1, 0.8] as const) {
        await recorder.getByLabel('范读音色').selectOption(voice)
        await recorder.getByLabel('范读语速').selectOption(String(speed))
        expect(calls).toBe(0)
        const name = takeKey(first.speak[1], speed, voice === standard ? undefined : voice)
        const target = name === first.speak[1] ? base : takes[name]
        expected.push(target.sha256)
        await listenForMP3(page, play)
        await expect.poll(() => page.evaluate(() => Reflect.get(window, 'takeHashes'))).toEqual(expected)
        await expect(play).toBeVisible()
      }
    }
    expect(await rates()).toEqual([1, 1, 1, 1, 1, 1])
    expect(new Set(expected).size).toBe(6)
    expect(calls).toBe(0)
  } finally {
    await server.close()
  }
})
