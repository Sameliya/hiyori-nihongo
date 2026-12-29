import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { inflateSync } from 'node:zlib'
import { Deflate, strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate'
import { fresh, type Profile } from '../src/lib/profile'
import { backup, createProfileStore, restore, saveKey } from '../src/lib/storage'

function environment(t: TestContext) {
  const events = new EventTarget()
  let limit = Infinity,
    writes = 0,
    locked = false
  const data = Object.create(null) as Record<string, string>
  const storage = new Proxy(data, {
    get(target, key: string) {
      if (key === 'getItem') return (k: string) => target[k] ?? null
      if (key === 'removeItem') return (k: string) => delete target[k]
      if (key === 'setItem')
        return (k: string, raw: string) => {
          if (k === saveKey) {
            assert.ok(locked)
            writes++
            if (raw.length > limit) throw new DOMException('storage full', 'QuotaExceededError')
          }
          target[k] = raw
        }
      return target[key]
    },
  })
  let queue = Promise.resolve()
  const locks = {
    request<T>(key: string, run: () => T) {
      assert.equal(key, saveKey)
      const pending = queue.then(() => {
        locked = true
        try {
          return run()
        } finally {
          locked = false
        }
      })
      queue = pending.then(
        () => {},
        () => {},
      )
      return pending
    },
  }
  for (const [key, value] of Object.entries({
    window: events,
    localStorage: storage,
    navigator: { locks },
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else Reflect.deleteProperty(globalThis, key)
    })
    Object.defineProperty(globalThis, key, { value, configurable: true })
  }
  return {
    data,
    cap: (size: number) => {
      limit = size
    },
    writes: () => writes,
    drain: () => queue,
    storageEvent: () => events.dispatchEvent(Object.assign(new Event('storage'), { key: saveKey })),
  }
}

function fixture() {
  const s = fresh()
  s.drafts['a'] = '文'.repeat(43000)
  s.drafts['b'] = ''
  const start = JSON.stringify(s).indexOf('"b":"') + 5
  // A surrogate pair straddles the first nominal boundary, far from any comma.
  s.drafts['b'] = 'b'.repeat(65535 - start) + '🎐' + '月'.repeat(18000)
  for (let i = 0; i < 28; i++) {
    s.drafts['letter:' + i] = ('海、山,"風"\nひらがな🌊' + i).repeat(2800)
  }
  assert.equal(JSON.stringify(s).slice(65535, 65537), '🎐')
  assert.ok(JSON.stringify(s).length > 1250000)
  return s
}
const legacy = (profile: Profile) =>
  '~' + Buffer.from(zlibSync(strToU8(JSON.stringify(profile)), { level: 1 })).toString('base64')
function check(raw: string, profile: Profile) {
  assert.equal(raw[0], '~')
  const data = Buffer.from(raw.slice(1), 'base64')
  const expected = JSON.stringify(profile)
  // Node validates the zlib trailer as well. The second decoder is the original app's.
  assert.equal(inflateSync(data).toString('utf8'), expected)
  assert.equal(strFromU8(unzlibSync(data)), expected)
}

test('旧原文和旧压缩档可写回，跨块假名、emoji、转义和备份往返无损', async (t) => {
  const env = environment(t)
  const small = fresh()
  env.data[saveKey] = JSON.stringify(small)
  const store = createProfileStore()
  assert.deepEqual(store.snapshot(), small)
  assert.equal(
    await store.confirm((s) => {
      s.day = 5
    }),
    true,
  )
  assert.equal(env.data[saveKey], JSON.stringify(store.snapshot()))
  env.data[saveKey] = legacy(fixture())
  env.storageEvent()
  assert.equal(store.locked(), false)
  const before = store.snapshot()
  assert.equal(
    await store.confirm((s) => {
      s.drafts['letter:7'] += '\ud800🌸'
    }),
    true,
  )
  assert.equal(store.snapshot().drafts['letter:7'], before.drafts['letter:7'] + '\ud800🌸')
  check(env.data[saveKey], store.snapshot())
  const reopened = createProfileStore()
  assert.deepEqual(reopened.snapshot(), store.snapshot())
  assert.deepEqual(await restore(await backup(reopened.snapshot(), ''), ''), store.snapshot())
  assert.ok(await reopened.replace(small))
  assert.equal(env.data[saveKey], JSON.stringify(reopened.snapshot()))
})

test('大档小改动复用已有压缩块，大小不变但内容变动时不会沿用旧答案', async (t) => {
  const env = environment(t)
  const store = createProfileStore()
  const calls = t.mock.method(Deflate.prototype, 'flush')
  const state = fixture()
  assert.ok(await store.replace(state))
  const initial = calls.mock.callCount()
  assert.ok(initial > 5)
  for (const key of ['letter:0', 'letter:13', 'letter:27']) {
    calls.mock.resetCalls()
    assert.ok(
      await store.confirm((s) => {
        s.drafts[key] = '新' + s.drafts[key].slice(1)
      }),
    )
    const count = calls.mock.callCount()
    assert.ok(count > 0 && count < initial / 2, 'Unexpected recompression count ' + count)
    check(env.data[saveKey], store.snapshot())
    assert.equal(store.snapshot().drafts[key][0], '新')
  }
})

test('两页交错提交、待写草稿及无缓存重开，锁内重读且不重复应用', async (t) => {
  const env = environment(t)
  const a = createProfileStore()
  assert.ok(await a.replace(fixture()))
  const b = createProfileStore()
  const revision = a.snapshot().revision
  assert.ok(
    a.commit((s) => {
      s.drafts['note:57'] = '途中'
    }),
  )
  const afterDraft = createProfileStore()
  const left = a.confirm((s) => {
    s.day = 57
  })
  const right = b.confirm((s) => {
    assert.equal(s.day, 57)
    s.name = '旅行者甲'
  })
  assert.equal(b.snapshot().revision, revision)
  assert.ok((await left) && (await right))
  await env.drain()
  env.storageEvent()
  assert.equal(a.snapshot().revision, revision + 3)
  assert.equal(b.snapshot().drafts['note:57'], '途中')
  assert.equal(afterDraft.snapshot().name, '旅行者甲')
  assert.deepEqual(Object.keys(env.data), [saveKey])
  check(env.data[saveKey], a.snapshot())
  assert.deepEqual(createProfileStore().snapshot(), b.snapshot())
})

test('余量只够旧压缩时回退，配额耗尽和损坏存档均拒绝覆盖', async (t) => {
  const env = environment(t)
  const store = createProfileStore()
  const before = fixture()
  const expected = { ...before, revision: 1 }
  const compact = legacy(expected)
  env.cap(compact.length)
  assert.ok(await store.replace(before))
  assert.equal(env.writes(), 2)
  assert.equal(env.data[saveKey], compact)
  env.cap(0)
  assert.equal(
    await store.confirm((s) => {
      s.day = 44
    }),
    false,
  )
  assert.equal(env.data[saveKey], compact)
  assert.deepEqual(store.snapshot(), expected)
  env.cap(Infinity)
  assert.ok(
    await store.confirm((s) => {
      s.day = 25
    }),
  )
  check(env.data[saveKey], store.snapshot())
  const damaged = (env.data[saveKey] = '~!!!')
  const update = t.mock.fn()
  assert.equal(await store.confirm(update), false)
  assert.equal(update.mock.callCount(), 0)
  assert.ok(store.locked())
  assert.equal(env.data[saveKey], damaged)
  assert.ok(await store.replace(before))
  assert.equal(store.locked(), false)
  check(env.data[saveKey], store.snapshot())
})

test('值班便签同步留下记录，旧页面不能覆盖已经落盘的答案或夹子', async (t) => {
  const env = environment(t)
  const key = 'duty:v1:hakata'
  const a = createProfileStore()
  assert.ok(await a.replace(fresh()))
  const b = createProfileStore()
  assert.ok(
    a.commit((s) => {
      s.drafts[key] = '已夹两段'
    }, key),
  )
  assert.ok(Object.keys(env.data).some((k) => k.startsWith(saveKey + '.pending.')))
  await env.drain()
  // The delayed tab has not received its storage notification yet.
  assert.equal(b.snapshot().drafts[key], undefined)
  assert.ok(
    b.commit((s) => {
      s.drafts[key] = '旧页的纸夹'
      s.drafts.other = '不应部分执行'
    }, key),
  )
  await env.drain()
  assert.equal(b.snapshot().drafts[key], '已夹两段')
  assert.equal(b.snapshot().drafts.other, undefined)
  assert.ok(
    b.commit((s) => {
      s.drafts[key] = '准备交班'
    }, key),
  )
  assert.ok(
    b.commit((s) => {
      s.drafts[key] = '已交班'
    }, key),
  )
  const reopened = createProfileStore()
  await env.drain()
  assert.equal(reopened.snapshot().drafts[key], '已交班')
  assert.deepEqual(Object.keys(env.data), [saveKey])
})

test('确认操作与排在后面的跨页草稿一起落盘，只公布一个最终版本', async (t) => {
  const env = environment(t)
  const start = fresh()
  env.data[saveKey] = JSON.stringify(start)
  const a = createProfileStore(),
    b = createProfileStore()
  const seen: string[] = []
  a.subscribe(() => seen.push(a.snapshot().drafts['note:7']))
  const submit = a.confirm((s) => {
    assert.equal(s.drafts['note:7'], '最后一次点选')
    s.drafts['note:7'] = '确认完成'
  })
  assert(
    b.commit((s) => {
      s.drafts['note:7'] = '最后一次点选'
    }),
  )
  env.storageEvent()
  assert.equal(b.snapshot().drafts['note:7'], '最后一次点选')
  assert(await submit)
  await env.drain()
  assert.deepEqual(seen, ['确认完成'])
  assert.equal(env.writes(), 1)
  assert.deepEqual(Object.keys(env.data), [saveKey])
  assert.equal(b.snapshot().drafts['note:7'], '确认完成')
  assert.deepEqual(a.snapshot(), b.snapshot())
  assert.deepEqual(createProfileStore().snapshot(), a.snapshot())
})

test('尚未合并的答案遇到配额不足，不能按旧版本确认，空间恢复后可重试', async (t) => {
  const env = environment(t)
  const original = JSON.stringify(fresh())
  env.data[saveKey] = original
  const page = createProfileStore()
  env.cap(0)
  const submit = page.confirm((s) => {
    s.name = '已提交'
  })
  assert(
    page.commit((s) => {
      s.drafts['answer'] = '只选一次'
    }),
  )
  assert.equal(await submit, false)
  await env.drain()
  assert.equal(env.data[saveKey], original)
  assert.equal(Object.keys(env.data).filter((k) => k.startsWith(saveKey + '.pending.')).length, 1)
  env.cap(Infinity)
  const other = createProfileStore()
  await env.drain()
  assert.notEqual(other.snapshot().name, '已提交')
  assert.equal(other.snapshot().drafts.answer, '只选一次')
  assert(Object.keys(env.data).length === 1)
  assert(
    await other.confirm((s) => {
      assert.equal(s.drafts.answer, '只选一次')
      s.name = '重试成功'
    }),
  )
  assert.equal(createProfileStore().snapshot().name, '重试成功')
})

test('一页已处理另一页的草稿，旧编辑没有可合并的内容时只清理队列', async (t) => {
  const env = environment(t)
  const p = fresh()
  p.drafts['note:7'] = '新版本'
  env.data[saveKey] = JSON.stringify(p)
  env.data[saveKey + '.pending.1'] = JSON.stringify({
    created: p.created,
    draft: ['note:7', '旧版本'],
    patches: [{ op: 'replace', path: ['drafts', 'note:7'], value: '过期的操作' }],
  })
  const store = createProfileStore()
  await env.drain()
  assert.deepEqual(store.snapshot(), p)
  assert.deepEqual(Object.keys(env.data), [saveKey])
  assert.equal(env.writes(), 0)
})
