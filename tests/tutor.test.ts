import assert from 'node:assert/strict'
import test from 'node:test'
import {
  consumeReply,
  apiPath,
  buildMessages,
  localTutor,
  requestChat,
  tutorModes,
} from '../src/lib/tutor'
import { fresh, mistake } from '../src/lib/profile'
import { readSources } from '../scripts/parse'
import { backup, restore } from '../src/lib/storage'
import { useLibrary } from '../src/lib/course'
const lib = readSources()
useLibrary(lib)
function split(text: string, step: number) {
  const bytes = new TextEncoder().encode(text)
  return new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        for (let j = 0; j < bytes.length; j += step) c.enqueue(bytes.slice(j, j + step))
        c.close()
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } },
  )
}
test('SSE 按 1–11 字节随机边界解码，支持心跳、角色帧、消息结尾', async () => {
  const make = (content: string) =>
    'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\r\n\r\n'
  const stream =
    ': ping\r\n\r\n' +
    'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n' +
    make('听起来') +
    make('自然です。') +
    make('次は？') +
    'data: [DONE]\r\n\r\n' +
    make('非法尾帧')
  for (let step = 1; step <= 11; step++) {
    const steps: string[] = []
    const result = await consumeReply(split(stream, step), (v) => steps.push(v))
    assert.equal(result, '听起来自然です。次は？')
    assert.deepEqual(steps, ['听起来', '听起来自然です。', '听起来自然です。次は？'])
  }
})
test('普通 JSON、HTTP 401、429、乱码、空载荷都可控', async () => {
  assert.equal(
    await consumeReply(Response.json({ choices: [{ message: { content: 'こんにちは' } }] }), () => {}),
    'こんにちは',
  )
  for (const r of [
    new Response('', { status: 401 }),
    new Response('', { status: 429 }),
    split('data: {broken}\n', 2),
    Response.json({ error: { message: 'sensitive-provider-message' } }),
    new Response(''),
  ]) {
    await assert.rejects(
      () => consumeReply(r, () => {}),
      (e) => e instanceof Error && !e.message.includes('sensitive-provider-message'),
    )
  }
})
test('仅注入本关与必要的练习数据，错题和自带密钥分离，离线各模式都有反馈', () => {
  const p = fresh(),
    d = lib.courses.find((x) => x.day === 95) || lib.courses.at(-1)!
  p.day = d.day
  p.name = '不要发送的姓名'
  p.drafts.secretNote = '不要发送的笔记'
  mistake(p, {
    id: 'user:miss',
    day: d.day,
    skill: '语法',
    prompt: 'わたし（ ）リンです。',
    given: 'わ',
    answer: 'は',
    why: '话题助词写法',
  })
  for (const mode of tutorModes) {
    const input = '私はリンです。'
    const m = buildMessages(p, d, mode, 1, [], input)
    const s = JSON.stringify(m)
    assert.ok([d.title, d.grammar.name, d.words[0].term, '话题助词写法'].every((v) => s.includes(v)))
    assert.doesNotMatch(s, /不要发送/)
    const reply = localTutor(p, d, mode, 1, input, [])
    assert.ok(reply.length > 20, mode)
  }
})
test('限制明文地址且拒绝重定向，取消请求，不发送用户密钥', async () => {
  assert.equal(apiPath('http://127.0.0.1:11434/v1/'), 'http://127.0.0.1:11434/v1/chat/completions')
  assert.equal(
    apiPath('https://example.test/v1/chat/completions'),
    'https://example.test/v1/chat/completions',
  )
  assert.throws(() => apiPath('http://example.test/v1'))
  assert.throws(() => apiPath('javascript:void(0)'))
  const ctl = new AbortController()
  ctl.abort()
  await assert.rejects(
    () => requestChat(fresh().settings, '', 'classroom', [], ctl.signal, () => {}),
    (e) => e instanceof DOMException && e.name === 'AbortError',
  )
})
test('全量 JSON 与密码保护备份，损坏与字段越界拒绝恢复', async () => {
  const p = fresh()
  p.drafts = { 'essay:9': '中断的作文。' }
  const str = await backup(p, '')
  assert.deepEqual(await restore(str, ''), p)
  await assert.rejects(() => restore(str.replace('中断', '中段'), ''))
  const pw = 'test-classroom'
  const encrypted = await backup(p, pw)
  assert.doesNotMatch(encrypted, /中断的作文/)
  await assert.rejects(() => restore(encrypted, 'bad-password'))
  assert.deepEqual(await restore(encrypted, pw), p)
  await assert.rejects(() => backup({ ...p, day: 395 }, ''))
})
test('流式响应结束边界与截断检测', async () => {
  const one = 'data: {"choices":[{"delta":{"content":"前半だけ"}}]}\n\n'
  for (const suffix of [
    '',
    'data: {"choices":[{"finish_reason":"length"}]}\n\n',
    'data: {"choices":[{"finish_reason":"content_filter"}]}\n\n',
  ]) {
    await assert.rejects(() => consumeReply(split(one + suffix, 3), () => {}), /中断/)
  }
  assert.equal(
    await consumeReply(split(one + 'data: {"choices":[{"finish_reason":"stop"}]}\n\n', 3), () => {}),
    '前半だけ',
  )
})
test('四个离线角色只追问未给出的信息，复盘锚定实际作答', () => {
  const cases = [
    ['王です。二泊です。', '和室', '二泊'],
    ['温かいそばで。', '飲み物', '温か'],
    ['納期に影響します。', '対策', '納期'],
    ['犬を探す旅です。', '場面', '探'],
  ]
  for (const [role, [s, prompt, last]] of cases.entries()) {
    const d = lib.courses[0],
      p = fresh()
    assert.match(localTutor(p, d, '对话', role, s, []), new RegExp(prompt))
    assert.match(
      localTutor(p, d, '对话', role, '结束对话', [{ role: 'user', content: s }]),
      new RegExp(last),
    )
  }
})
test('伴学解释只向相关操作附上当前拆句、任务和错题', () => {
  const d = lib.courses[94],
    s = fresh()
  s.drafts['position:95:clause'] = '12'
  const msg = buildMessages(s, d, '诊断', 0, [], '请说明主干。')
  assert.ok(msg[0].content.includes('分かったからではない。'))
  assert.ok(localTutor(s, d, '诊断', 0, '解释本段', []).includes(d.parts[12].note))
  assert.ok(
    !buildMessages(s, d, '对话', 0, [], 'こんにちは')[0].content.includes('分かったからではない。'),
  )
})
