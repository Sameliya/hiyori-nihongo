import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fresh, logEvent, profileSchema } from '../src/lib/profile'
import { readRecord, writeRecord, migrateRecords, domains } from '../src/lib/domains'
import { journalChange, changedRecords, replayRecords } from '../src/lib/operations'
import { backup, restore, verify } from '../src/lib/storage'
import { newCode, keysFromCode, decryptCopy, encryptChanges, foldCopy } from '../src/services/crypt'
import { combine, share, localize, equal, sections, reunite, slotCount } from '../src/services/replica'
import { applyKnowledge } from '../src/knowledge/engine'
import { start } from '../src/adventure/session'
import { produce } from 'immer'
import { retryAnswer, selectAnswer } from '../src/records/answers'
const today = Date.UTC(2026, 10, 1)
const sample = () => {
  const p = fresh()
  p.created = today
  p.name = '林田'
  writeRecord(p, 'adventure:v1:3', start(74))
  p.drafts['note:3'] = '下次来时记得带伞。'
  p.conversations['tutor:1'] = [{ role: 'user', content: '不应上传的对话' }]
  p.drafts['tutor:1'] = '本地临时会话'
  p.drafts['conversation-start:tutor:1'] = '1572'
  p.settings.model = 'personal-workspace'
  p.sound = { mode: 'place', level: 0.25, foley: true, touch: true, chosen: true }
  p.vault = { iv: 'AA==', cipher: 'AQ==' }
  p.revision = 5
  applyKnowledge(p, {
    id: 'ので',
    day: 3,
    type: 'grammar',
    label: 'ので',
    at: today,
    eventId: 'g1',
    rating: 3,
  })
  return p
}
test('账号只同步学习区，聊天、设备密钥、接口偏好和本机声音权限不会进入密文原料', () => {
  const p = sample(),
    portable = share(p)
  const text = sections(portable).join('')
  for (const value of [
    '不应上传',
    '本地临时会话',
    'personal-workspace',
    'tutor:',
    '1572',
    'AQ==',
    'foley',
    'vault',
    'conversations',
  ])
    assert(!text.includes(value), value)
  assert.equal(sections(portable).length, slotCount)
  assert.deepEqual(reunite(sections(portable)), portable)
  const device = fresh()
  device.settings.model = '本机自己的'
  device.conversations['tutor:8'] = [{ role: 'user', content: '这里也有一条' }]
  device.drafts['tutor:5'] = '本地文本'
  const next = localize(portable, device)
  assert.equal(next.name, p.name)
  assert.equal(next.settings.model, '本机自己的')
  assert.deepEqual(next.conversations, device.conversations)
  assert.equal(next.drafts['tutor:5'], '本地文本')
  assert.equal(next.drafts['note:3'], p.drafts['note:3'])
  assert.equal(next.vault, null)
  assert.equal(next.sound, undefined)
  assert.deepEqual(next.domains, p.domains)
  assert.deepEqual(next.knowledge, p.knowledge)
})
test('恢复码导入不可导出密钥，复制加密区块后可往返，错码、缺块或混用账号都拒绝', async () => {
  const code = newCode()
  const { key, proof } = await keysFromCode(code)
  assert.equal(key.extractable, false)
  assert.equal((await keysFromCode(' ' + code + '\n')).proof, proof)
  await assert.rejects(() => keysFromCode('abcdef'))
  const user = { key, account: 'account-A' }
  const own = share(sample())
  const parts = await encryptChanges(user, own)
  assert.equal(parts.length, slotCount)
  assert(!JSON.stringify(parts).includes(proof))
  const copy = foldCopy(undefined, { version: 1, at: today, parts })
  const same = await decryptCopy(user, copy)
  assert.deepEqual(same, own)
  assert.deepEqual(await encryptChanges(user, same, own), [])
  assert.throws(() => foldCopy(undefined, { version: 1, at: today, parts: parts.slice(0, -1) }))
  assert.throws(() => foldCopy(copy, { version: 2, at: today, parts: [parts[1], parts[1]] }))
  await assert.rejects(() => decryptCopy({ ...user, account: 'account-B' }, copy))
  await assert.rejects(async () =>
    decryptCopy({ ...user, key: (await keysFromCode(newCode())).key }, copy),
  )
  const updated = share(sample())
  updated.drafts['note:3'] = '只改一行'
  const delta = await encryptChanges(user, updated, own)
  assert.equal(delta.length, 1)
  const two = foldCopy(copy, { version: 2, at: today + 1, parts: delta })
  assert.deepEqual(await decryptCopy(user, two), updated)
  assert.deepEqual(await decryptCopy(user, copy), own)
})
test('不同题目及同一日不同步骤自动合并，同一回合和同一知识点被改动时只返回待确认项', () => {
  const base = sample(),
    one = structuredClone(base),
    two = structuredClone(base)
  one.steps[2] = ['听力']
  two.steps[2] = ['精读']
  logEvent(one, 'a', '语法', true, 5, 2, '练习', 0, today + 5)
  logEvent(two, 'b', '词汇', false, 0, 2, '练习', 0, today + 3)
  writeRecord(one, 'adventure:v1:4', start(12))
  writeRecord(two, 'adventure:v1:7', start(27))
  const result = combine(share(base), share(one), share(two))
  assert.deepEqual(result.conflicts, [])
  assert.deepEqual(result.merged?.steps[2], ['听力', '精读'])
  assert.deepEqual(
    result.merged?.log.map((v) => v.id),
    ['b', 'a'],
  )
  assert.deepEqual(Object.keys(result.merged?.domains?.adventure ?? {}), ['3', '4', '7'])
  writeRecord(two, 'adventure:v1:4', start(21))
  two.drafts['note:3'] = '丙'
  one.drafts['note:3'] = '丁'
  const rejected = combine(share(base), share(one), share(two))
  assert.equal(rejected.merged, undefined)
  assert.deepEqual(rejected.conflicts.sort(), ['adventure', 'drafts'])
  const a = sample(),
    b = sample()
  applyKnowledge(a, {
    id: 'ので',
    day: 3,
    type: 'grammar',
    label: 'ので',
    at: today + 1,
    eventId: 'g2',
    rating: 3,
  })
  applyKnowledge(b, {
    id: 'ので',
    day: 3,
    type: 'grammar',
    label: 'ので',
    at: today + 2,
    eventId: 'g3',
    rating: 1,
  })
  assert.deepEqual(combine(share(base), share(a), share(b)).conflicts, ['knowledge'])
})
test('迁移十四类进度时保留草稿、损坏旧值及未知版本，导入时不产生双份数据', async () => {
  assert.equal(domains.length, 14)
  assert.equal(slotCount, 37, '原有分块的序号不能因新增答题记录而变化')
  const p = fresh()
  p.drafts['adventure:v1:3'] = JSON.stringify(start(19))
  p.drafts['clue:v1:8'] = JSON.stringify({ marked: false })
  p.drafts['parcel:v1:1'] = JSON.stringify({ ledger: {}, sets: 0 })
  p.drafts['recall:v1:1'] = '[]'
  p.drafts['duty:v1:test'] = 'incomplete'
  p.drafts['trial:v2:other'] = 'from another version'
  p.drafts['note:5'] = '{"not":"state"}'
  p.drafts['adventure:v1:4'] = JSON.stringify({ ...start(3), future: true })
  const valid = verify(p)
  assert.deepEqual(valid.domains?.adventure?.[3], start(19))
  assert.deepEqual(valid.domains?.parcel?.[1], { ledger: {}, sets: 0 })
  assert.equal(valid.domains?.adventure?.[4], undefined)
  assert.deepEqual(valid.domains?.recall?.[1], [])
  assert.equal(valid.drafts['adventure:v1:3'], undefined)
  for (const key of ['duty:v1:test', 'trial:v2:other', 'note:5', 'adventure:v1:4'])
    assert.equal(valid.drafts[key], p.drafts[key])
  assert.equal(JSON.parse(readRecord(valid, 'clue:v1:8')!).marked, false)
  const check = structuredClone(valid)
  migrateRecords(check)
  assert.deepEqual(valid, check)
  const raw = await backup(p, '')
  const restored = await restore(raw, '')
  assert.deepEqual(restored, valid)
  restored.drafts['adventure:v1:3'] = JSON.stringify(start(71))
  assert.throws(() => verify(restored), /不一致/)
  assert.equal(
    profileSchema.safeParse({ ...valid, domains: { version: 1, adventure: { 3: { seed: -1 } } } })
      .success,
    false,
  )
})
test('操作记录只存领域、时间、版本和随机编号，封顶九十六项，独立窗口首写不会互相替换', () => {
  const p = fresh()
  const left = produce(p, (s) => writeRecord(s, 'adventure:v1:3', start(11)))
  const right = produce(p, (s) => writeRecord(s, 'adventure:v1:4', start(21)))
  const both = produce(left, (s) => replayRecords(s, changedRecords(p, right)))
  assert.equal(both.domains?.adventure?.['3'].seed, 11)
  assert.equal(both.domains?.adventure?.['4'].seed, 21)
  let previous = journalChange(p, both)
  for (let i = 1; i <= 116; i++)
    previous = journalChange(previous, {
      ...previous,
      revision: i,
      drafts: { 'note:4': '非公开习作' + i },
    })
  assert.equal(previous.changes?.length, 96)
  const events = previous.changes!
  assert.equal(new Set(events.map((e) => e.id)).size, 96)
  assert.ok(events.every((e) => e.changes.length === 1 && e.changes[0] === 'drafts'))
  assert.ok(!JSON.stringify(events).includes('非公开'))
  assert.ok(equal(profileSchema.parse(previous), previous))
})

test('同一个已同步的考场在两端分别交卷，不能合出两次有效成绩', () => {
  const base = fresh()
  const sitting = {
    id: 'boss7',
    index: 0,
    stage: 0,
    seed: 5,
    start: today,
    deadline: today + 600000,
    timed: true,
    answers: [1],
    flagged: [],
    played: [],
    seconds: [10],
    break: false,
  }
  base.attempts.boss7 = sitting
  const first = structuredClone(base),
    second = structuredClone(base)
  delete first.attempts.boss7
  delete second.attempts.boss7
  first.scores.unshift({ id: 'boss7', at: today + 5500, passed: true, right: 1, score: 100, sitting })
  second.scores.unshift({ id: 'boss7', at: today + 6500, passed: true, right: 1, score: 100, sitting })
  assert.deepEqual(combine(share(base), share(first), share(second)), { conflicts: ['scores'] })
})

test('旧版云端草稿升级后首次增量同步同时移走旧字段，订正或编辑其他内容都可在另一端重开', async () => {
  const { key } = await keysFromCode(newCode())
  const user = { key, account: 'diary-upgrade' }
  const older = fresh()
  older.drafts['quiz:3:1'] = '2'
  older.drafts['advanced:v1:context:障壁'] = '境界'
  older.drafts['clue:v1:3'] = JSON.stringify({ marked: false })
  older.drafts['note:3'] = '雨快停了。'
  const first = foldCopy(undefined, {
    version: 1,
    at: today,
    parts: await encryptChanges(user, share(older)),
  })
  const source = await decryptCopy(user, first)
  assert.equal(source.domains?.quiz?.['3:1'].answer, 2)
  assert.equal(source.domains?.supplement?.['context:障壁'].first, '境界')
  assert.deepEqual(source.drafts, { 'note:3': '雨快停了。' })
  for (const amend of [true, false]) {
    const next = structuredClone(source)
    if (amend) {
      assert(retryAnswer(next, '3:1'))
      assert(selectAnswer(next, '3:1', 0))
    } else next.name = '千代'
    const delta = await encryptChanges(user, next, source)
    assert.deepEqual(
      delta.map((p) => p.slot),
      amend ? [2, 19] : [0, 2, 19],
    )
    const second = foldCopy(first, { version: 2, at: today + 1, parts: delta })
    const freshSession = await decryptCopy(user, second)
    assert.deepEqual(freshSession, next)
    assert.deepEqual(await encryptChanges(user, freshSession, freshSession), [])
    const onlyNote = structuredClone(freshSession)
    onlyNote.drafts['note:3'] = '雨停了。'
    const small = await encryptChanges(user, onlyNote, freshSession)
    assert.deepEqual(
      small.map((p) => p.slot),
      [2],
    )
    const third = foldCopy(second, { version: 3, at: today + 2, parts: small })
    assert.deepEqual(await decryptCopy(user, third), onlyNote)
  }
})
