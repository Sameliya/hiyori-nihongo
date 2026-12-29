// Course text, numeric fixtures and an injected HTTP stub only. No live
// microphones, audio engines, browser media, cloud credentials or network.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { createPronunciationService } from '../server/pronunciation.mjs'
import { assessTake } from '../src/services/pronunciationRequest.ts'
import {
  base64Wav,
  checkWav,
  maxBase64,
  maxCharacters,
  maxSamples,
  pcm16Wav,
  sampleRate,
  validAssessment,
  validReference,
} from '../src/services/pronunciation-contract.mjs'

const reference = '田中先生、おはようございます。'
const endpoint = 'https://test-resource.cognitiveservices.azure.com'
const key = 'dummy-test-credential'
const route = {
  method: 'POST',
  path: 'pronunciation/assess',
  authorization: 'Bearer browser-token',
  now: 123,
}
const data = () => ({ rate: 16000, channels: [new Float32Array([0, -1, 1, 0])] })
const raw = pcm16Wav(data().channels, sampleRate)
const body = { consent: true, reference, wav: base64Wav(raw) }
const report = { accuracy: 87.5, words: [{ text: '先生', accuracy: 92, error: 'None' }] }
const best = {
  AccuracyScore: report.accuracy,
  Words: [{ Word: '先生', AccuracyScore: 92, ErrorType: 'None' }],
}
const vendor = (payload) => Response.json({ RecognitionStatus: 'Success', NBest: [payload] })
const mock = (fetch, opts = {}) => {
  assert.equal(typeof fetch, 'function')
  return createPronunciationService({ endpoint, key, fetch, ...opts })
}
const sample = (changes = {}) => ({ ...route, body: { ...body, ...changes } })

test('把浮点数组写成 16 kHz 单声道 PCM16、双声道取平均，保留正负满幅', () => {
  const bytes = pcm16Wav([new Float32Array([-2, -0.5, 0, 0.25, 2])], 16000)
  assert.equal(checkWav(bytes), null)
  const v = Buffer.from(bytes)
  assert.equal(v.subarray(0, 4).toString(), 'RIFF')
  assert.equal(v.readUInt32LE(4), v.length - 8)
  assert.equal(v.subarray(8, 16).toString(), 'WAVEfmt ')
  assert.deepEqual(
    [
      v.readUInt16LE(20),
      v.readUInt16LE(22),
      v.readUInt32LE(24),
      v.readUInt32LE(28),
      v.readUInt16LE(32),
      v.readUInt16LE(34),
    ],
    [1, 1, 16000, 32000, 2, 16],
  )
  assert.equal(v.subarray(36, 40).toString(), 'data')
  assert.equal(v.readUInt32LE(40), 10)
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((n) => v.readInt16LE(44 + 2 * n)),
    [-32768, -16384, 0, 8192, 32767],
  )
  const stereo = pcm16Wav([new Float32Array([1, 0.5, -1]), new Float32Array([-1, 1, 0])], 16000)
  const pcm = Buffer.from(stereo)
  assert.deepEqual(
    [0, 1, 2].map((n) => pcm.readInt16LE(44 + 2 * n)),
    [0, 24575, -16384],
  )
  assert.deepEqual(Buffer.from(base64Wav(bytes), 'base64'), v)
})
test('拒绝错误采样率、损坏的通道、静音及超过 30 秒的片段，绝不截断后发送', () => {
  for (const channels of [
    [],
    [new Float32Array(0)],
    [new Float32Array([1, Number.NaN])],
    [new Float32Array([1, Infinity])],
    [new Float32Array(4), new Float32Array(3)],
    Array(3).fill(new Float32Array(3)),
  ])
    assert.throws(() => pcm16Wav(channels, 16000), /wav/)
  assert.throws(() => pcm16Wav(data().channels, 44100), /wav/)
  for (const x of [0, 0.7, -0.11])
    assert.throws(() => pcm16Wav([new Float32Array(2000).fill(x)], 16000), /silence/)
  const edge = new Float32Array(maxSamples + 1)
  edge[0] = 1
  assert.throws(() => pcm16Wav([edge], 16000), /duration/)
  const full = pcm16Wav([edge.subarray(0, maxSamples)], 16000)
  assert.equal(checkWav(full), null)
  assert.equal(full.length, 960044)
  assert.equal(base64Wav(full).length, maxBase64)
  assert(
    Buffer.byteLength(
      JSON.stringify({ ...body, wav: base64Wav(full), reference: '日'.repeat(maxCharacters) }),
    ) <
      2 * 1024 * 1024,
  )
})
test('短句检查保留日文原样，拒绝空白、控制符和超长输入', () => {
  for (const text of ['あ', 'シュウマイ', '林', '令和 8 年です。', '𠮟る。', '行'.repeat(240)])
    assert.equal(validReference(text), true)
  for (const text of [
    null,
    '',
    '  ',
    'X',
    '日本語\nEnglish',
    ' 日本語',
    '送信\u0000',
    '試す\u202e',
    '読'.repeat(241),
  ])
    assert.equal(validReference(text), false)
})
test('每课三个跟读入口的参考句都能原样通过检查', () => {
  const library = new URL('../public/library.json', import.meta.url)
  const { courses } = JSON.parse(readFileSync(library, 'utf8'))
  assert.ok(courses.length > 0)
  for (const lesson of courses) {
    const texts = [lesson.speak[1], lesson.grammar.example, lesson.listen[0].jp]
    texts.forEach((text, i) => assert.ok(validReference(text), `第 ${lesson.day} 课，第 ${i + 1} 句`))
  }
})
test('没有单次授权时不解码、不请求，取消后不接受迟到的结果', async () => {
  let decodes = 0,
    requests = 0
  const decode = async () => {
    decodes++
    return data()
  }
  const send = async () => {
    requests++
    return report
  }
  const controller = new AbortController()
  for (const consent of [false, 'true', 1, undefined])
    await assert.rejects(assessTake(consent, reference, controller.signal, decode, send), /consent/)
  await assert.rejects(assessTake(true, '', controller.signal, decode, send), /reference/)
  controller.abort()
  await assert.rejects(assessTake(true, reference, controller.signal, decode, send), {
    name: 'AbortError',
  })
  assert.equal(decodes, 0)
  const mid = new AbortController()
  await assert.rejects(
    assessTake(
      true,
      reference,
      mid.signal,
      async () => {
        mid.abort()
        return decode()
      },
      send,
    ),
    { name: 'AbortError' },
  )
  assert.equal(requests, 0)
  const late = new AbortController()
  await assert.rejects(
    assessTake(true, reference, late.signal, decode, async () => {
      late.abort()
      return send()
    }),
    { name: 'AbortError' },
  )
  assert.equal(requests, 1)
})
test('单次操作只提交当前原句和规范 WAV，失败无重试，缺失真实分数不接受', async () => {
  const controller = new AbortController()
  let count = 0
  const send = async (payload, signal) => {
    count++
    assert.deepEqual(payload, body)
    assert.equal(signal, controller.signal)
    return report
  }
  assert.deepEqual(await assessTake(true, reference, controller.signal, async () => data(), send), report)
  assert.equal(count, 1)
  await assert.rejects(
    assessTake(
      true,
      reference,
      controller.signal,
      async () => data(),
      async () => {
        count++
        throw Error('timeout')
      },
    ),
    /timeout/,
  )
  assert.equal(count, 2)
  await assert.rejects(
    assessTake(
      true,
      reference,
      controller.signal,
      async () => data(),
      async () => ({ text: reference, score: 100 }),
    ),
    /no_assessment/,
  )
  for (const bad of [
    null,
    {},
    { accuracy: 10 },
    { ...report, accuracy: Infinity },
    { ...report, pitch: 50 },
    { ...report, words: [{ text: 'リン', error: 'Tone' }] },
    { ...report, words: [{ text: '時', accuracy: -1 }] },
  ])
    assert.equal(validAssessment(bad), false)
})
test('托管服务默认缺配置时关闭，仅接受运营方配置的 HTTPS 资源域名', async () => {
  let calls = 0
  const stop = () => {
    calls++
    throw Error('unexpected')
  }
  for (const opts of [
    { key: '' },
    { key: 'a\nb' },
    { endpoint: '' },
    { endpoint: 'http://bad.example.net' },
    { endpoint: endpoint + '/path' },
    { endpoint: endpoint + '.elsewhere.invalid' },
    { endpoint: 'https://127.0.0.1/' },
    { endpoint: 'https://user@fake.cognitiveservices.azure.com/' },
  ]) {
    const host = mock(stop, opts)
    assert.equal(host.enabled, false)
    assert.equal((await host.handle(sample())).status, 503)
  }
  const host = mock(stop)
  assert.equal((await host.handle({ ...sample(), path: 'pronunciation' })).status, 404)
  assert.equal((await host.handle({ ...sample(), method: 'GET' })).status, 405)
  assert.equal(calls, 0)
})
test('服务端拒绝未授权、非规范编码、文件尾追加数据、非法声道和长度，绝不访问上游', async () => {
  let calls = 0
  const host = mock(async () => {
    calls++
    return vendor(best)
  })
  for (const value of [undefined, false, 'yes', 1])
    assert.equal((await host.handle(sample({ consent: value }))).status, 400)
  for (const change of [
    { locale: 'en-US' },
    { url: endpoint },
    { account: 'a' },
    { reference: '文'.repeat(241) },
    { reference: 27 },
    { wav: 'not-a-wav' },
    { wav: body.wav + '=' },
    { wav: '\n' + body.wav.slice(1) },
    { wav: body.wav + 'AAAA' },
  ])
    assert.equal((await host.handle(sample(change))).status, 400)
  for (const i of [0, 4, 8, 12, 16, 20, 22, 24, 28, 32, 34, 36, 40]) {
    const modified = Uint8Array.from(raw)
    modified[i] ^= 1
    assert.equal((await host.handle(sample({ wav: base64Wav(modified) }))).body.error, 'wav')
  }
  const zero = Uint8Array.from(raw)
  zero.fill(0, 44)
  assert.equal((await host.handle(sample({ wav: base64Wav(zero) }))).status, 422)
  assert.equal((await host.handle(sample({ wav: 'A'.repeat(maxBase64 + 4) }))).status, 413)
  assert.equal(calls, 0)
})
test('只向发音评估接口转交 WAV 和固定的日语逐词参数，清理缓冲区和多余字段', async () => {
  let wire, retained
  const host = mock(
    async (url, init) => {
      wire = { url, ...init, body: Buffer.from(init.body) }
      retained = init.body
      return vendor({
        ...best,
        ProsodyScore: 100,
        Confidence: 0.965,
        Display: '不返回原转写',
        Lexical: 'private',
        PronScore: 82.8,
        FluencyScore: 75,
        CompletenessScore: 91,
        Words: [
          { ...best.Words[0], Phonemes: [{ Phoneme: 'x', AccuracyScore: 100 }] },
          { Word: '田中', AccuracyScore: 0, ErrorType: 'Omission' },
          { Word: 'こんにちは', ErrorType: 'Insertion' },
          { Word: 'おはよう', AccuracyScore: 63, ErrorType: 'Mispronunciation' },
        ],
      })
    },
    { endpoint: endpoint + '/' },
  )
  const answer = await host.handle(sample())
  assert.equal(
    wire.url,
    endpoint + '/stt/speech/recognition/conversation/cognitiveservices/v1?language=ja-JP&format=detailed',
  )
  assert.equal(wire.method, 'POST')
  assert.equal(wire.redirect, 'error')
  assert.equal(wire.cache, 'no-store')
  assert.equal(wire.credentials, 'omit')
  assert(wire.signal instanceof AbortSignal)
  assert.equal(wire.headers['Content-Type'], 'audio/wav; codecs=audio/pcm; samplerate=16000')
  assert.equal(wire.headers['Ocp-Apim-Subscription-Key'], key)
  assert.equal(wire.headers.Authorization, undefined)
  assert(!JSON.stringify(wire.headers).includes('browser-token'))
  assert.deepEqual(
    JSON.parse(Buffer.from(wire.headers['Pronunciation-Assessment'], 'base64').toString('utf8')),
    {
      ReferenceText: reference,
      GradingSystem: 'HundredMark',
      Granularity: 'Word',
      Dimension: 'Comprehensive',
      EnableMiscue: 'True',
    },
  )
  assert.deepEqual(wire.body, Buffer.from(raw))
  assert(retained.every((b) => b === 0))
  assert.deepEqual(answer, {
    status: 200,
    body: {
      accuracy: 87.5,
      overall: 82.8,
      fluency: 75,
      completeness: 91,
      words: [
        report.words[0],
        { text: '田中', error: 'Omission' },
        { text: 'こんにちは', error: 'Insertion' },
        { text: 'おはよう', accuracy: 63, error: 'Mispronunciation' },
      ],
    },
  })
})
test('零分与缺值分开处理，跳过不可信词字段，不用识别或自制分数填补', async () => {
  const nested = mock(async () =>
    vendor({
      PronunciationAssessment: { AccuracyScore: 0, ProsodyScore: 90, PronScore: -1 },
      Words: [
        { Word: '雨', PronunciationAssessment: { AccuracyScore: 0 } },
        { Word: '通', ErrorType: 'None' },
        { Word: '<style>', AccuracyScore: 4 },
        { Word: '词', ErrorType: 'unknown' },
      ],
    }),
  )
  assert.deepEqual(await nested.handle(sample()), {
    status: 200,
    body: { accuracy: 0, words: [{ text: '雨', accuracy: 0 }] },
  })
  for (const value of [
    { Confidence: 1, Display: reference },
    { PronScore: 99 },
    { AccuracyScore: '99' },
    { AccuracyScore: 103 },
    { AccuracyScore: 90, Words: Array(481).fill(best.Words[0]) },
  ])
    assert.equal((await mock(async () => vendor(value)).handle(sample())).body.error, 'no_assessment')
})
test('连接失败、无声、上游超限或原文附在异常中时只返回固定错误，不重试', async () => {
  for (const [out, status, error] of [
    [() => new Response('private', { status: 401 }), 502, 'unavailable'],
    [() => new Response('private', { status: 429 }), 429, 'provider_busy'],
    [() => new Response('private', { status: 302 }), 502, 'unavailable'],
    [() => new Response('bad-json'), 502, 'unavailable'],
    [() => new Response('x'.repeat(512 * 1024 + 4)), 502, 'unavailable'],
    [() => Response.json({ RecognitionStatus: 'NoMatch' }), 422, 'no_speech'],
    [() => Response.json({ RecognitionStatus: 'InitialSilenceTimeout' }), 422, 'no_speech'],
    [() => Response.json({ RecognitionStatus: 'Success', NBest: [] }), 502, 'no_assessment'],
    [
      () => {
        throw Error('private ' + reference)
      },
      502,
      'unavailable',
    ],
  ]) {
    let n = 0
    const host = mock(async () => {
      n++
      return out()
    })
    assert.deepEqual(await host.handle(sample()), { status, body: { error } })
    assert.equal(n, 1)
  }
})

test('静音、超时长或不支持的解码样本在设备端拦下，不会送出', async () => {
  const stop = new AbortController()
  let posts = 0
  for (const [take, expected] of [
    [{ ...data(), rate: 48000 }, /wav/],
    [{ rate: sampleRate, channels: [new Float32Array(16000)] }, /silence/],
    [{ rate: sampleRate, channels: [new Float32Array(maxSamples + 1)] }, /duration/],
  ]) {
    await assert.rejects(
      assessTake(
        true,
        reference,
        stop.signal,
        async () => take,
        async () => {
          posts++
          return report
        },
      ),
      expected,
    )
  }
  assert.equal(posts, 0)
})

test('服务端超时清空请求缓冲区，既不重试也不返回上游的错误内容', async (t) => {
  const controller = new AbortController()
  const watch = t.mock.method(AbortSignal, 'timeout', () => controller.signal)
  let n = 0,
    held
  const host = mock(async (_, init) => {
    n++
    held = init.body
    controller.abort()
    throw Error('Do not reveal provider details')
  })
  assert.deepEqual(await host.handle(sample()), { status: 504, body: { error: 'provider_timeout' } })
  assert(held.every((b) => b === 0))
  assert.equal(n, 1)
  assert.equal(watch.mock.calls[0].arguments[0], 15000)
})

test('同意、编码、站内请求、评分解析与显示契约可串联，所有字段均来自注入样本', async () => {
  const c = new AbortController()
  let count = 0
  const host = mock(async () => {
    count++
    return vendor(best)
  })
  const score = await assessTake(
    true,
    reference,
    c.signal,
    async () => data(),
    async (payload) => {
      const res = await host.handle({ ...route, body: payload })
      assert.equal(res.status, 200)
      return res.body
    },
  )
  assert.equal(count, 1)
  assert.deepEqual(score, report)
})
