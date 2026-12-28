import test from 'node:test'
import assert from 'node:assert/strict'
import { fresh } from '../src/lib/profile'
import { availableHistory, isolatePreviousChats, rememberBoundary } from '../src/lib/conversation'
test('旧服务和离线对话保留在历史记录中，换地址后不附加给新服务', () => {
  const p = fresh(),
    key = 'tutor:1:诊断',
    chat = 'tutor:1:对话:0'
  p.conversations[key] = Array.from({ length: 40 }, () => ({
    role: 'assistant' as const,
    content: 'old endpoint',
  }))
  p.conversations[chat] = [{ role: 'user', content: 'offline role play' }]
  isolatePreviousChats(p)
  assert.equal(availableHistory(p, key, chat).length, 0)
  function add(local: boolean) {
    const history = p.conversations[key]
    const prior = history.length
    history.push(
      { role: 'user', content: 'new request' },
      { role: 'assistant', content: local ? 'private' : 'new reply' },
    )
    p.conversations[key] = history.slice(-40)
    rememberBoundary(p, key, prior, local)
  }
  add(false)
  assert.deepEqual(
    availableHistory(p, key, chat).map((s) => s.content),
    ['new request', 'new reply'],
  )
  add(true)
  assert.equal(availableHistory(p, key).length, 0)
  for (let i = 0; i < 8; i++) add(false)
  assert(availableHistory(p, key).every((x) => x.content.startsWith('new ')))
  assert.equal(availableHistory(p, key).length, 8)
  assert(p.conversations[key].some((s) => s.content === 'private'))
})
