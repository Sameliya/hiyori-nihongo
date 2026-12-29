import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { produceWithPatches } from 'immer'
import { deflateSync } from 'node:zlib'
import { fresh, type Profile, type Sitting } from '../src/lib/profile'
import { createProfileStore, saveKey, verify } from '../src/lib/storage'
import { readRecord, writeRecord } from '../src/lib/domains'
import { changedRecords } from '../src/lib/operations'
import { choiceCounts } from '../src/lib/course'
import { blockKey } from '../src/lib/editions'
import { start } from '../src/adventure/session'

// Genuine operations from a pre-migration writer, including the order in
// which it serialized fields. No navigation or browser profile is involved.
function write(before: Profile, key: string, after?: string, guard = true) {
  const [next, patches] = produceWithPatches(before, (draft) => {
    if (after === undefined) delete draft.drafts[key]
    else draft.drafts[key] = after
  })
  return {
    next,
    op: { created: before.created, patches, ...(guard && { draft: [key, before.drafts[key] ?? null] }) },
  }
}
function queue(t: TestContext, profile: Profile, ops: unknown[]) {
  const data: Record<string, string> = { [saveKey]: JSON.stringify(profile) }
  ops.forEach((op, n) => {
    const raw = JSON.stringify(op)
    data[saveKey + '.pending.' + String(n).padStart(5, '0')] =
      n % 2 ? '~' + deflateSync(raw).toString('base64') : raw
  })
  let writes = 0,
    block = false
  const storage = new Proxy(data, {
    get(target, key: string) {
      if (key === 'getItem') return (k: string) => target[k] ?? null
      if (key === 'setItem')
        return (k: string, v: string) => {
          if (k === saveKey) {
            if (block) throw new DOMException('storage full', 'QuotaExceededError')
            writes++
          }
          target[k] = v
        }
      if (key === 'removeItem') return (k: string) => delete target[k]
      return target[key]
    },
  })
  let waiting = Promise.resolve<unknown>(null)
  const locks = {
    request: (key: string, fn: () => unknown) => {
      assert.equal(key, saveKey)
      waiting = waiting.then(fn, fn)
      return waiting
    },
  }
  for (const [key, value] of Object.entries({
    window: new EventTarget(),
    localStorage: storage,
    navigator: { locks },
  })) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, key)
    t.after(() => {
      if (prev) Object.defineProperty(globalThis, key, prev)
      else Reflect.deleteProperty(globalThis, key)
    })
    Object.defineProperty(globalThis, key, { configurable: true, value })
  }
  return {
    data,
    writes: () => writes,
    block: (v: boolean) => {
      block = v
    },
    drain: () => waiting,
    async reopen() {
      const first = createProfileStore()
      const second = createProfileStore()
      await waiting
      assert.equal(first.locked(), false)
      assert.equal(second.locked(), false)
      assert.deepEqual(Object.keys(data), [saveKey])
      const persisted = verify(JSON.parse(data[saveKey]))
      assert.deepEqual(first.snapshot(), persisted)
      assert.deepEqual(second.snapshot(), persisted)
      for (let i = 0; i < 2; i++) {
        const freshPage = createProfileStore()
        assert.equal(freshPage.locked(), false)
        assert.deepEqual(freshPage.snapshot(), persisted)
      }
      return persisted
    },
  }
}

test('旧版精读 replace 后连续确认，旧字段顺序不误判，双页只写一次且两次重开可用', async (t) => {
  const p = fresh(),
    key = 'clue:v1:1'
  p.drafts[key] = JSON.stringify({ marked: false, selected: 1 })
  const a = write(p, key, JSON.stringify({ marked: false, selected: 2 }))
  const b = write(a.next, key, JSON.stringify({ marked: true, first: 2, selected: 2 }))
  const stale = write(p, key, JSON.stringify({ selected: 3, marked: false }))
  assert.equal(a.op.patches[0].op, 'replace')
  const env = queue(t, p, [a.op, b.op, stale.op])
  const saved = await env.reopen()
  assert.equal(env.writes(), 1)
  assert.equal(saved.revision, p.revision + 2)
  assert.equal(saved.drafts[key], undefined)
  assert.deepEqual(saved.domains?.clue?.['1'], { selected: 2, first: 2, marked: true })
})

test('旧版新增和删除同一行，最后一次 remove 清理业务记录且不抹掉其他进度', async (t) => {
  const p = fresh(),
    a = 'clue:v1:5',
    b = 'clue:v1:8'
  p.drafts[a] = JSON.stringify({ selected: 2, marked: false })
  p.drafts['note:8'] = '未寄出的信'
  const clear = write(p, a),
    set = write(clear.next, b, JSON.stringify({ marked: false }))
  const change = write(set.next, b, JSON.stringify({ selected: 0, marked: false }), false)
  const again = write(change.next, a, JSON.stringify({ marked: false, selected: 1 }))
  const remove = write(again.next, a)
  assert.deepEqual(
    [clear, set, change, again, remove].map((op) => op.op.patches[0].op),
    ['remove', 'add', 'replace', 'add', 'remove'],
  )
  const env = queue(t, p, [clear.op, set.op, change.op, again.op, remove.op])
  const result = await env.reopen()
  assert.equal(readRecord(result, a), undefined)
  assert.deepEqual(result.domains?.clue, { '8': { selected: 0, marked: false } })
  assert.deepEqual(result.drafts, { 'note:8': '未寄出的信' })
})

test('新旧记录夹杂，过期批次整体跳过，正确批次只更新指定的业务行', async (t) => {
  const p = fresh(),
    key = 'adventure:v1:3'
  const previous = start(12)
  p.drafts[key] = JSON.stringify({ current: previous.current, seed: previous.seed, history: [] })
  const next = start(32)
  const a = write(p, key, JSON.stringify({ history: [], current: next.current, seed: next.seed }))
  const before = verify(a.next)
  const after = structuredClone(before)
  writeRecord(after, key, start(54))
  const now = { created: p.created, records: changedRecords(before, after), patches: [] }
  const late = write(a.next, key, JSON.stringify(start(61)))
  late.op.patches.push({ op: 'add', path: ['drafts', 'note:9'], value: '过期内容' })
  const other = write(p, 'note:10', '已送达')
  const env = queue(t, p, [a.op, now, late.op, other.op])
  const saved = await env.reopen()
  assert.deepEqual(saved.domains?.adventure?.['3'], start(54))
  assert.deepEqual(saved.drafts, { 'note:10': '已送达' })
  assert.equal(saved.revision, 3)
})

test('旧版含额外字段的业务行原样保留，自由文本草稿不按 JSON 解释', async (t) => {
  const p = fresh(),
    key = 'adventure:v1:2'
  p.drafts[key] = JSON.stringify(start(7))
  p.drafts['note:1'] = '{"first":1,"last":2}'
  const future = JSON.stringify({ ...start(11), future: true })
  const other = write(p, 'note:1', '不能把自由文本按字段比较')
  other.op.draft = ['note:1', '{"last":2,"first":1}']
  const env = queue(t, p, [write(p, key, future, false).op, other.op])
  const after = await env.reopen()
  assert.equal(after.drafts[key], future)
  assert.equal(after.domains?.adventure?.['2'], undefined)
  assert.equal(after.drafts['note:1'], p.drafts['note:1'])
})

test('配额不足时旧主档和旧操作日志都保留，恢复空间再重开可合并', async (t) => {
  const p = fresh(),
    key = 'clue:v1:2'
  p.drafts[key] = JSON.stringify({ selected: 2, marked: false })
  const op = write(p, key, JSON.stringify({ selected: 3, marked: false })).op
  const env = queue(t, p, [op])
  env.block(true)
  const open = createProfileStore()
  await assert.rejects(env.drain(), { name: 'QuotaExceededError' })
  assert.equal(open.locked(), false)
  assert.equal(env.data[saveKey], JSON.stringify(p))
  assert.equal(Object.keys(env.data).length, 2)
  env.block(false)
  const saved = await env.reopen()
  assert.equal(env.writes(), 1)
  assert.deepEqual(saved.domains?.clue?.[2], { selected: 3, marked: false })
  assert.equal(saved.drafts[key], undefined)
})

test('旧页尚未收到换档通知，迟到文本和业务记录不能写入另一人的存档', async (t) => {
  const p = { ...fresh(), created: 1000, revision: 3, name: '甲' }
  const env = queue(t, p, [])
  const current = createProfileStore(),
    late = createProfileStore()
  const other = { ...fresh(), created: 2000, name: '乙' }
  assert(await current.replace(other, 3))
  assert.equal(late.snapshot().name, '甲')
  late.commit((s) => {
    s.drafts['note:1'] = '甲未发出的信'
    writeRecord(s, 'clue:v1:1', { selected: 0, marked: false })
  })
  const newer = current.commit((s) => {
    s.drafts['note:2'] = '乙的笔记'
  })
  assert(newer)
  await env.drain()
  const saved = await env.reopen()
  assert.equal(saved.name, '乙')
  assert.equal(saved.created, other.created)
  assert.equal(saved.revision, 5)
  assert.deepEqual(saved.drafts, { 'note:2': '乙的笔记' })
  assert.equal(readRecord(saved, 'clue:v1:1'), undefined)
  assert.equal(late.snapshot().name, '乙')
  assert.equal(env.writes(), 2)
})
test('换档前已排队等待写锁的确认操作不会在新的学习者上执行', async (t) => {
  const p = { ...fresh(), created: 1100, name: '甲' }
  const env = queue(t, p, [])
  const a = createProfileStore(),
    b = createProfileStore()
  const save = a.replace({ ...fresh(), created: 2200, name: '乙' })
  const change = t.mock.fn((s: Profile) => {
    s.name = '旧用户的提交'
  })
  const submitted = b.confirm(change)
  assert(await save)
  assert.equal(await submitted, false)
  assert.equal(change.mock.callCount(), 0)
  assert.equal(b.snapshot().name, '乙')
  assert.equal(b.locked(), false)
  assert.equal(env.writes(), 1)
  assert.equal((await env.reopen()).name, '乙')
})
test('旧页的确认操作过期也须保留新档自己的待写记录', async (t) => {
  const p = { ...fresh(), created: 1000, name: '甲' }
  const env = queue(t, p, [])
  const a = createProfileStore(),
    b = createProfileStore()
  assert(await a.replace({ ...fresh(), created: 2000, name: '乙' }))
  const change = t.mock.fn((s: Profile) => {
    s.name = '过期'
  })
  const old = b.confirm(change)
  assert(
    a.commit((s) => {
      s.day = 58
    }),
  )
  assert.equal(await old, false)
  await env.drain()
  assert.equal(change.mock.callCount(), 0)
  const saved = await env.reopen()
  assert.equal(saved.day, 58)
  assert.equal(saved.name, '乙')
})
test('旧版本的已存操作也要比对创建时间，同一份档的正常跨页编辑不以修订号冲突为由跳过', async (t) => {
  const p = { ...fresh(), created: 3000, name: '甲', revision: 4 }
  const other = { ...fresh(), created: 4000, name: '乙' }
  const env = queue(t, p, [write(other, 'note:1', '乙的文字').op, write(p, 'note:2', '同档有效').op])
  const saved = await env.reopen()
  assert.equal(saved.revision, 5)
  assert.deepEqual(saved.drafts, { 'note:2': '同档有效' })
  const a = createProfileStore(),
    b = createProfileStore()
  assert(
    await a.confirm((s) => {
      s.name = '甲同学'
    }),
  )
  assert(
    b.commit((s) => {
      s.drafts['note:3'] = '同档第二次修改'
    }),
  )
  await env.drain()
  assert(
    await a.confirm((s) => {
      s.day = 9
    }),
  )
  const after = await env.reopen()
  assert.equal(after.created, p.created)
  assert.equal(after.day, 9)
  assert.equal(after.name, '甲同学')
  assert.equal(after.revision, 8)
  assert.deepEqual(after.drafts, { 'note:2': '同档有效', 'note:3': '同档第二次修改' })
})
test('空白首次多页同开，各有独立临时创建时间，合并笔记、业务记录和确认操作', async (t) => {
  const env = queue(t, fresh(), [])
  delete env.data[saveKey]
  let time = Date.UTC(2027, 0, 1)
  t.mock.method(Date, 'now', () => ++time)
  const a = createProfileStore(),
    b = createProfileStore(),
    c = createProfileStore()
  const initial = a.snapshot().created
  assert.notEqual(initial, b.snapshot().created)
  assert.notEqual(initial, c.snapshot().created)
  assert(
    a.commit((s) => {
      s.drafts['note:6'] = '首份笔记'
    }),
  )
  assert(
    b.commit((s) => {
      writeRecord(s, 'clue:v1:9', { selected: 3, marked: false })
    }),
  )
  assert(
    await c.confirm((s) => {
      s.name = '第一位旅客'
    }),
  )
  await env.drain()
  const saved = await env.reopen()
  assert.equal(saved.created, initial)
  assert.equal(saved.drafts['note:6'], '首份笔记')
  assert.equal(saved.domains?.clue?.[9].selected, 3)
  assert.equal(saved.name, '第一位旅客')
  assert.equal(saved.revision, 3)
})
test('非空主档已被清除，原页面提交不能仅靠旧操作日志重建主档', async (t) => {
  const p = { ...fresh(), created: 999, revision: 15, name: '甲' }
  const env = queue(t, p, [])
  const a = createProfileStore(),
    b = createProfileStore()
  delete env.data[saveKey]
  a.commit((s) => {
    s.drafts['note:4'] = '不应出现在新档'
  })
  const submit = t.mock.fn((s: Profile) => {
    s.day = 10
  })
  assert.equal(await b.confirm(submit), false)
  await env.drain()
  assert.equal(env.writes(), 0)
  assert.equal(submit.mock.callCount(), 0)
  assert.deepEqual(Object.keys(env.data), [])
  assert.equal(a.snapshot().drafts['note:4'], undefined)
  assert.equal(a.locked(), false)
})
test('排队的显式替换不能盖掉另一页刚换入的学习者', async (t) => {
  const p = { ...fresh(), created: 1000, revision: 3 }
  const env = queue(t, p, [])
  const a = createProfileStore(),
    b = createProfileStore()
  const first = a.replace({ ...fresh(), created: 2000, name: '乙' })
  const second = b.replace({ ...fresh(), created: 3000, name: '丙' })
  assert(await first)
  assert.equal(await second, false)
  assert.equal(env.writes(), 1)
  assert.equal(b.snapshot().name, '乙')
  assert.equal((await env.reopen()).name, '乙')
})
test('旧队列的整档替换必须属于当前学习者，迟到的替换不能抹掉在前的有效操作', async (t) => {
  const a = { ...fresh(), created: 1000, name: '甲' }
  const b = { ...fresh(), created: 2000, name: '乙', revision: 8 }
  const env = queue(t, b, [
    write(b, 'note:9', '乙的进度').op,
    { created: a.created, patches: [], replace: { ...a, name: '旧页的恢复' } },
    write(a, 'note:10', '甲的过期笔记').op,
  ])
  const saved = await env.reopen()
  assert.equal(saved.created, b.created)
  assert.equal(saved.name, '乙')
  assert.equal(saved.revision, 9)
  assert.deepEqual(saved.drafts, { 'note:9': '乙的进度' })
  assert.equal(env.writes(), 1)
})
test('旧队列连续换档，只保留最后一个有效替换及其后的同档修改，兼容旧精读字段顺序', async (t) => {
  const a = { ...fresh(), created: 1000, name: '甲', revision: 7 }
  const b = { ...fresh(), created: 2000, name: '乙' }
  const c = { ...fresh(), created: 3000, name: '丙' }
  const key = 'clue:v1:4'
  c.drafts[key] = JSON.stringify({ marked: false, selected: 1 })
  const env = queue(t, a, [
    write(a, 'note:2', '换档前').op,
    { created: a.created, patches: [], replace: b },
    write(b, 'note:3', '第二份档').op,
    { created: b.created, patches: [], replace: c },
    write(c, key, JSON.stringify({ marked: true, first: 1, selected: 1 })).op,
    { created: a.created, patches: [], replace: a },
    { ...write(a, 'note:4', '新手页也不能混入').op, persisted: false },
    write(c, 'note:5', '丙的笔记').op,
  ])
  const saved = await env.reopen()
  assert.equal(saved.created, c.created)
  assert.equal(saved.name, '丙')
  assert.equal(saved.revision, 11)
  assert.deepEqual(saved.drafts, { 'note:5': '丙的笔记' })
  assert.deepEqual(saved.domains?.clue?.[4], { selected: 1, first: 1, marked: true })
  assert.equal(env.writes(), 1)
})
test('等待换档时主档损坏，先保留原文，另一页修复成功后本页不能再无条件覆盖', async (t) => {
  const p = { ...fresh(), created: 1000, name: '甲' }
  const env = queue(t, p, [])
  const a = createProfileStore(),
    b = createProfileStore()
  const next = { ...fresh(), created: 2000, name: '乙' }
  const updating = a.replace(next, p.revision)
  const recovering = b.replace({ ...fresh(), created: 3000, name: '丙' })
  const damaged = (env.data[saveKey] = '{"schema":1,"revision":')
  assert.equal(await updating, false)
  assert.equal(await recovering, false)
  assert.equal(a.locked(), true)
  assert.equal(b.locked(), true)
  assert.equal(env.data[saveKey], damaged)
  assert.equal(env.writes(), 0)
  assert(await a.replace(next))
  assert.equal(await b.replace({ ...fresh(), created: 3000, name: '丙' }), false)
  assert.equal(b.locked(), false)
  assert.equal(b.snapshot().name, '乙')
  assert.equal((await env.reopen()).name, '乙')
  assert.equal(env.writes(), 1)
})
test('同档的云端替换预期修订号过期，拒绝覆盖并立即显示另一页面刚保存的进度', async (t) => {
  const p = { ...fresh(), created: 1000, revision: 3 }
  const env = queue(t, p, [])
  const a = createProfileStore(),
    b = createProfileStore()
  assert(
    await a.confirm((s) => {
      s.day = 42
    }),
  )
  assert.equal(await b.replace({ ...p, day: 2 }, p.revision), false)
  assert.equal(b.snapshot().day, 42)
  assert.equal(b.snapshot().revision, 4)
  assert.deepEqual(b.committed(), b.snapshot())
  assert.equal(env.writes(), 1)
})
test('首开两页同时确认时共用首个创建时间，预留空操作不计进度且不会留在磁盘', async (t) => {
  const env = queue(t, fresh(), [])
  delete env.data[saveKey]
  let time = Date.UTC(2027, 0, 2)
  t.mock.method(Date, 'now', () => ++time)
  const a = createProfileStore(),
    b = createProfileStore()
  const created = a.snapshot().created
  assert.notEqual(created, b.snapshot().created)
  assert.deepEqual(Object.keys(env.data), [])
  const first = a.confirm((s) => {
    s.name = '第一位乘客'
  })
  const second = b.confirm((s) => {
    s.day = 34
  })
  assert(await first)
  assert(await second)
  const saved = await env.reopen()
  assert.equal(saved.created, created)
  assert.equal(saved.revision, 2)
  assert.equal(saved.name, '第一位乘客')
  assert.equal(saved.day, 34)
  assert.equal(saved.changes?.length, 2)
  assert.equal(env.writes(), 2)
})
test('首次空页面确认未发生变更，不能仅因预留了创建时间便产生存档或修订', async (t) => {
  const env = queue(t, fresh(), [])
  delete env.data[saveKey]
  const page = createProfileStore()
  assert(await page.confirm(() => {}))
  assert.equal(page.snapshot().revision, 0)
  assert.deepEqual(Object.keys(env.data), [])
  assert.equal(env.writes(), 0)
})
test('空白页同时遇到另一页导入，排队的确认、迟到的笔记和再次换档均不能覆盖导入档', async (t) => {
  const env = queue(t, fresh(), [])
  delete env.data[saveKey]
  let time = Date.UTC(2027, 0, 3)
  t.mock.method(Date, 'now', () => ++time)
  const a = createProfileStore(),
    b = createProfileStore(),
    c = createProfileStore(),
    d = createProfileStore()
  const saved = { ...fresh(), created: 555, name: '恢复的存档' }
  const loading = a.replace(saved)
  const callback = t.mock.fn((s: Profile) => {
    s.name = '空白页的姓名'
  })
  const second = b.confirm(callback)
  assert(await loading)
  assert.equal(await second, false)
  assert.equal(callback.mock.callCount(), 0)
  assert(
    c.commit((s) => {
      s.drafts['note:1'] = '空白页尚未提交的内容'
    }),
  )
  assert.equal(await d.replace({ ...fresh(), created: 112233, name: '另一份存档' }), false)
  await env.drain()
  const after = await env.reopen()
  assert.equal(after.name, '恢复的存档')
  assert.equal(after.created, saved.created)
  assert.deepEqual(after.drafts, {})
  assert.equal(after.revision, 1)
  assert.equal(env.writes(), 1)
})
test('无写锁环境中迁移旧精读记录，不能顺带放行同档上一轮试卷的过期操作', async (t) => {
  const p = fresh()
  const before = choiceCounts.N1B
  choiceCounts.N1B = Array(101).fill(4)
  t.after(() => {
    if (before) choiceCounts.N1B = before
    else delete choiceCounts.N1B
  })
  const sitting: Sitting = {
    id: 'N1B',
    start: 12000,
    deadline: 19000,
    seed: 24,
    timed: true,
    index: 0,
    stage: 0,
    break: false,
    answers: Array(101).fill(-1),
    seconds: Array(101).fill(0),
    flagged: [],
    played: [],
  }
  p.attempts.N1B = sitting
  const key = 'clue:v1:4'
  p.drafts[key] = JSON.stringify({ marked: false, selected: 0 })
  const stale = write(p, key, JSON.stringify({ marked: false, selected: 2 })).op
  stale.patches.push({ op: 'replace', path: ['attempts', 'N1B', 'answers', 0], value: 2 })
  const valid = write(p, key, JSON.stringify({ marked: false, selected: 1 })).op
  const env = queue(t, p, [
    { ...stale, blocks: [['N1B', blockKey({ ...sitting, start: 1000, seed: 15 })]] },
    valid,
  ])
  Object.defineProperty(navigator, 'locks', { value: undefined })
  const saved = await env.reopen()
  assert.equal(saved.attempts.N1B.answers[0], -1)
  assert.deepEqual(saved.domains?.clue?.[4], { selected: 1, marked: false })
  assert.equal(saved.revision, 1)
  assert.equal(env.writes(), 1)
})

test('升级时仍排队的日课重试和 N1 订正按原顺序接入新账本，过期答案不能挤掉新答案', async (t) => {
  const p = fresh()
  const id = 'quiz:3:1'
  p.drafts[id] = '2'
  p.drafts['advanced:v1:context:障壁'] = '境界'
  const retry = write(p, id)
  const answer = write(retry.next, id, '0')
  const stale = write(p, id, '1')
  const repair = write(answer.next, 'advanced:v1:context:障壁:fixed', '障壁')
  const env = queue(t, p, [retry.op, answer.op, stale.op, repair.op])
  const state = await env.reopen()
  assert.deepEqual(state.domains?.quiz?.['3:1'], { first: null, answer: 0 })
  assert.deepEqual(state.domains?.supplement?.['context:障壁'], { first: '境界', fixed: '障壁' })
  assert.deepEqual(state.drafts, {})
  assert(!state.knowledge)
})
