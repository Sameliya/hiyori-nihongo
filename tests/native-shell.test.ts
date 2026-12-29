import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test, type TestContext } from 'node:test'
import { setImmediate as tick } from 'node:timers/promises'
import { start } from '../src/adventure/session'
import { changeDuty, dutyKey, type Assignment, type DutyAction } from '../src/duty/record'
import { applyKnowledge } from '../src/knowledge/engine'
import { wordTopic } from '../src/knowledge/schedule'
import { migrateRecords, readRecord } from '../src/lib/domains'
import { enqueue, fresh, type Profile } from '../src/lib/profile'
import { cached, resource } from '../src/lib/resources'
import { applyTransfer, week } from '../src/pilot/transfer'
import { Device } from '../src/native/device'
import { nativeImpact, hasNativeHaptics } from '../src/native/haptics'
import { listeningRequest, observeLifecycle } from '../src/native/lifecycle'
import { PushBinding, type Binding } from '../src/native/push'
import { disabled, planReminders, reconcile, validDestination } from '../src/native/reminders'
import {
  nativeRuntime,
  hasBundledCourse,
  reminderSignature,
  type Local,
  type NativeRuntime,
  type PendingReminder,
  type Push,
  type Reminder,
} from '../src/native/runtime'

const day = 86400000
const noon = new Date(2026, 0, 8, 12).getTime()
const all = { call: true, note: true, review: true }
const fake: NativeRuntime = {
  kind: 'hiyori-native-v1',
  platform: 'android',
  onActive: () => () => {},
  onOpen: () => () => {},
}
function temporary(t: TestContext, key: string, value: unknown) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { value, configurable: true })
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, key, prior)
    else Reflect.deleteProperty(globalThis, key)
  })
}
function card(p: Profile, at: number, name = '庭・にわ') {
  enqueue(
    p,
    { id: 'word:' + name, kind: '单词', front: name, back: '院子', day: 1, skill: '词汇', audio: name },
    at,
  )
}
function waiting(p: Profile) {
  const q: Assignment = JSON.parse(readFileSync('content/duty/hakata.json', 'utf8'))
  const send = (i: 0 | 1 | 2, ...actions: DutyAction[]) => {
    for (const action of actions)
      assert.ok(changeDuty(p, q, i, readRecord(p, dutyKey(q.id)), action, noon + (i === 2 ? day : 0)))
  }
  send(
    0,
    { kind: 'begin', seed: 41 },
    { kind: 'transcript' },
    { kind: 'choose', index: q.call.correct },
    { kind: 'submit' },
    { kind: 'close' },
  )
  send(
    1,
    ...q.desk.proof.map((index) => ({ kind: 'clip' as const, index })),
    { kind: 'choose', index: q.desk.correct },
    { kind: 'submit' },
    { kind: 'close' },
  )
  return () =>
    send(2, { kind: 'transcript' }, { kind: 'submit', text: q.later.accept[0] }, { kind: 'close' })
}
function clear(p: Profile) {
  const session = start(12)
  const common = { ...session.current, solved: true, last: '听林的留言' }
  session.history = [common, common, common, common]
  session.firstRun = session.history
  session.firstAt = noon
  p.drafts['adventure:v1:1'] = JSON.stringify(session)
}
function simulator() {
  let granted = true
  let pending: PendingReminder[] = [{ id: 42 }]
  const schedule: Reminder[] = []
  const cancelled: number[] = []
  const asks: boolean[] = []
  const local: Local = {
    async permission(ask) {
      asks.push(ask)
      return granted ? 'granted' : 'denied'
    },
    async pending() {
      return pending
    },
    async schedule(list) {
      schedule.push(...list)
      pending.push(...list.map((r) => ({ id: r.id, signature: reminderSignature(r) })))
    },
    async cancel(ids) {
      cancelled.push(...ids)
      pending = pending.filter((p) => !ids.includes(p.id))
    },
  }
  return {
    local,
    schedule,
    cancelled,
    asks,
    deny: () => {
      granted = false
    },
  }
}

test('没有原生桥的网页和 Node 导入时无硬件副作用，网页对象和前台触感分离', (t) => {
  assert.equal(hasNativeHaptics(), false)
  assert.equal(nativeImpact('stamp'), false)
  const shell = { setTimeout, clearTimeout }
  temporary(t, 'window', shell)
  assert.equal(nativeRuntime(), undefined)
  assert.equal(hasBundledCourse(), false)
  assert.equal(nativeImpact('stamp'), false)
  Object.assign(shell, { __HIYORI_NATIVE__: { kind: fake.kind, platform: 'ios' } })
  assert.equal(nativeRuntime(), undefined)
  let count = 0
  Object.assign(shell, {
    __HIYORI_NATIVE__: {
      ...fake,
      impact: async () => {
        count++
      },
    },
  })
  const doc = { hidden: true }
  temporary(t, 'document', doc)
  assert.equal(hasBundledCourse(), true)
  assert.equal(hasNativeHaptics(), true)
  assert.equal(nativeImpact('stamp'), true)
  assert.equal(count, 0)
  doc.hidden = false
  assert.equal(nativeImpact('stamp'), true)
  assert.equal(count, 1)
})

test('随包资源读取只走本机路径，拒绝远端地址和目录逃逸，无需网络或缓存 API', async (t) => {
  const doc = { baseURI: 'capacitor://localhost/index.html' }
  temporary(t, 'window', { __HIYORI_NATIVE__: fake })
  temporary(t, 'document', doc)
  const requested: string[] = []
  temporary(t, 'fetch', async (url: URL) => {
    requested.push(url.href)
    return new Response('{}')
  })
  assert.equal((await resource('data/sample.json')).ok, true)
  doc.baseURI = 'https://localhost/index.html'
  assert.equal((await cached('data/sample.json'))?.ok, true)
  await assert.rejects(resource('https://example.invalid/course.json'))
  await assert.rejects(resource('data/../course.json'))
  assert.deepEqual(requested, [
    'capacitor://localhost/data/sample.json',
    'https://localhost/data/sample.json',
  ])
})

test('计时听解等待载入时切到后台，回前台后不能消费之前的播放请求', () => {
  const doc = Object.assign(new EventTarget(), { hidden: false, defaultView: new EventTarget() })
  let active = (_value: boolean) => {}
  let pauses = 0
  const shell = {
    ...fake,
    onActive: (fn: (active: boolean) => void) => {
      active = fn
      return () => {
        active = () => {}
      }
    },
  }
  const request = (asked = true) =>
    listeningRequest(asked, () => pauses++, shell, doc as unknown as Document)
  const delayed = request()
  active(false)
  active(true)
  assert.equal(doc.hidden, false)
  assert.equal(delayed.take(), false)
  assert.equal(pauses, 1)
  delayed.remove()
  active(false)
  assert.equal(pauses, 1)
  const leaving = request()
  doc.defaultView.dispatchEvent(new Event('pagehide'))
  assert.equal(leaving.take(), false)
  leaving.remove()
  const hidden = request()
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(hidden.take(), false)
  hidden.remove()
  const direct = request()
  assert.equal(direct.take(), true)
  assert.equal(direct.take(), false)
  direct.remove()
  const idle = request(false)
  assert.equal(idle.take(), false)
  idle.remove()
})

test('提醒按实际值班交接、首次过站和卡片到期安排，已作答和未开通都不排，点击只认站内目的地', () => {
  const p = fresh()
  assert.deepEqual(planReminders(p, all, noon), [])
  clear(p)
  const finish = waiting(p)
  card(p, noon + 2 * day)
  card(p, noon + 2 * day + 5000, '家・いえ')
  assert.deepEqual(planReminders(p, disabled, noon), [])
  const plan = planReminders(p, all, noon)
  migrateRecords(p)
  assert.ok(p.domains?.duty?.hakata)
  assert.ok(p.domains?.adventure?.[1])
  assert.deepEqual(planReminders(p, all, noon), plan)
  assert.deepEqual(
    plan.map((r) => [r.kind, r.at, r.route]),
    [
      ['call', noon + day, 'duty/hakata'],
      ['review', noon + 2 * day, 'today'],
      ['note', noon + week, 'transfer/1'],
    ],
  )
  assert.equal(
    plan.every((r) => validDestination(r.route)),
    true,
  )
  for (const route of [
    'https://example.invalid/',
    '//host',
    'duty/hakata/../',
    'transfer/0',
    'transfer/100',
    'settings',
    'review?url=',
  ])
    assert.equal(validDestination(route), false)
  assert.doesNotMatch(JSON.stringify(plan), /にわ|院子|听林的留言/)
  finish()
  assert.ok(applyTransfer(p, 1, { type: 'open' }, noon + week))
  assert.ok(applyTransfer(p, 1, { type: 'submit', pick: 0 }, noon + week))
  assert.deepEqual(
    planReminders(p, all, noon).map((r) => r.kind),
    ['review'],
  )
  assert.deepEqual(planReminders(p, all, noon + week), [])
})

test('FSRS 共享到期覆盖旧卡，独立节点不会漏排，夜间顺延，限制系统待发量', () => {
  const p = fresh()
  const id = '庭・にわ'
  card(p, noon + day, id)
  assert.ok(applyKnowledge(p, { ...wordTopic(id, 1), eventId: 'item-1', rating: 3, at: noon }))
  p.knowledge!.nodes['word:' + id].memory.due = new Date(2026, 0, 10, 22).toISOString()
  const next = new Date(2026, 0, 11, 9).getTime()
  assert.deepEqual(
    planReminders(p, all, noon).map((r) => r.at),
    [next],
  )
  delete p.cards['word:' + id]
  assert.deepEqual(
    planReminders(p, all, noon).map((r) => r.at),
    [next],
  )
  for (let i = 1; i < 80; i++) card(p, noon + i * day, '庭・' + i)
  assert.equal(planReminders(p, all, noon).length, 32)
})

test('系统已有的相同提醒保留，变更先撤后排，同日已触发不再提醒，其他来源不动', async () => {
  const { local, schedule, cancelled } = simulator()
  const p = fresh()
  card(p, noon + day)
  const first = planReminders(p, all, noon)
  const slots = await reconcile(local, first, {}, noon)
  await reconcile(local, first, slots, noon)
  assert.equal(schedule.length, 1)
  assert.deepEqual(cancelled, [])
  const adjusted = { ...first[0], at: first[0].at + 60000 }
  const saved = await reconcile(local, [adjusted], slots, noon)
  assert.equal(schedule.length, 2)
  assert.deepEqual(cancelled, [first[0].id])
  card(p, adjusted.at + 90000, '家・いえ')
  assert.deepEqual(planReminders(p, all, adjusted.at + 1, saved), [])
  await reconcile(local, [], saved, noon)
  assert.deepEqual(cancelled, [first[0].id, first[0].id])
})

test('首次启动不询问权限，开启后只在本机保存，系统撤销或手动关闭后自动撤单', async (t) => {
  let data = ''
  temporary(t, 'localStorage', {
    getItem: () => data,
    setItem: (_key: string, value: string) => {
      data = value
    },
  })
  const { local, schedule, cancelled, asks, deny } = simulator()
  const p = fresh()
  card(p, Date.now() + day)
  function create() {
    const device = new Device({ ...fake, local }, async () => {})
    device.committed(p)
    return device
  }
  const app = create()
  await app.syncLocal()
  assert.deepEqual(asks, [])
  await app.syncLocal({ kind: 'review', enabled: true })
  assert.deepEqual(asks, [true])
  assert.equal(schedule.length, 1)
  assert.doesNotMatch(data, /院子|にわ/)
  const loaded = create()
  await loaded.syncLocal()
  assert.equal(loaded.snapshot().choices.review, true)
  assert.deepEqual(asks, [true, false])
  await loaded.syncLocal({ kind: 'review', enabled: false })
  assert.equal(cancelled.length, 1)
  await loaded.syncLocal({ kind: 'review', enabled: true })
  deny()
  await loaded.syncLocal()
  assert.equal(loaded.snapshot().choices.review, false)
  assert.equal(cancelled.length, 2)
  assert.match(loaded.snapshot().localStatus, /系统设置/)
})

test('前后台多重信号只关停一次，恢复时不碰媒体，并在卸载后移除监听', () => {
  let active = (_value: boolean) => {}
  let pause = 0,
    resume = 0,
    stop = 0,
    recorder = 0
  const host = new EventTarget()
  const doc = Object.assign(new EventTarget(), {
    hidden: false,
    querySelectorAll: () => [{ pause: () => pause++ }],
  })
  host.addEventListener('hiyori-native-pause', () => recorder++)
  const detach = observeLifecycle(
    {
      ...fake,
      onActive: (fn) => {
        active = fn
        return () => {
          active = () => {}
        }
      },
    },
    () => stop++,
    () => resume++,
    doc as unknown as Document,
    host as Window & typeof globalThis,
  )
  active(false)
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  host.dispatchEvent(new Event('pagehide'))
  active(true)
  host.dispatchEvent(new Event('pageshow'))
  assert.deepEqual([stop, pause, recorder, resume], [1, 1, 1, 0])
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual([stop, pause, recorder, resume], [1, 1, 1, 1])
  detach()
  active(false)
  host.dispatchEvent(new Event('pagehide'))
  assert.equal(stop, 1)
})

function pushHarness() {
  const log: string[] = []
  const asks: boolean[] = []
  const saves: (Binding | undefined)[] = []
  const tokens: ((token: string) => void)[] = []
  const requests: { method: string; body: Record<string, unknown> }[] = []
  let fail = false
  const push: Push = {
    async permission(ask) {
      asks.push(ask)
      return 'granted'
    },
    async subscribe(onToken) {
      log.push('listen')
      tokens.push(onToken)
      return () => log.push('remove')
    },
    async register() {
      log.push('register')
    },
    async unregister() {
      log.push('unregister')
    },
  }
  const remote = new PushBinding({
    platform: 'ios',
    push,
    status: () => {},
    save: (v) => saves.push(v),
    send: async (request) => {
      requests.push(request)
      if (fail) throw Error('offline')
    },
  })
  return {
    push,
    remote,
    requests,
    log,
    asks,
    saves,
    tokens,
    offline: (value: boolean) => {
      fail = value
    },
  }
}

test('远程推送先授权再监听，令牌轮转复用安装编号，关闭后拒绝旧回调，离线注销自动重试', async () => {
  const { remote, requests, log, asks, saves, tokens, offline } = pushHarness()
  await remote.sync('account-a')
  assert.deepEqual(asks, [])
  await remote.sync('account-a', true)
  assert.deepEqual(asks, [true])
  assert.deepEqual(log, ['listen', 'register'])
  tokens[0]('first-token')
  tokens[0]('second-token')
  await tick()
  const id = saves[0]!.installation
  assert.deepEqual(
    requests.map((r) => [r.method, r.body]),
    [
      ['PUT', { installation: id, platform: 'ios', token: 'first-token' }],
      ['PUT', { installation: id, platform: 'ios', token: 'second-token' }],
    ],
  )
  assert.doesNotMatch(JSON.stringify(saves), /token/)
  offline(true)
  await remote.sync('account-a', false)
  assert.equal(saves.at(-1)?.enabled, false)
  assert.deepEqual(log.slice(-2), ['remove', 'unregister'])
  offline(false)
  tokens[0]('too-late')
  await remote.sync('account-a')
  await tick()
  assert.equal(saves.at(-1), undefined)
  assert.deepEqual(
    requests.slice(2).map((r) => [r.method, r.body]),
    [
      ['DELETE', { installation: id }],
      ['DELETE', { installation: id }],
    ],
  )
})

test('系统权限弹窗引发的前台事件不会覆盖开启操作，切换账号不会沿用同意，登出清理注册', async () => {
  const { remote, requests, push, log, saves, tokens } = pushHarness()
  push.permission = async (ask) => {
    if (ask) void remote.sync('account-a')
    return 'granted'
  }
  await remote.sync('account-a', true)
  const old = saves.at(-1)?.installation
  assert.ok(old)
  await remote.sync('account-b')
  tokens[0]('old')
  await tick()
  assert.equal(saves.at(-1), undefined)
  assert.equal(requests.length, 0)
  assert.equal(log.at(-1), 'unregister')
  push.permission = async () => 'granted'
  await remote.sync('account-b', true)
  assert.notEqual(saves.at(-1)?.installation, old)
  await remote.sync()
  tokens.at(-1)!('late')
  await tick()
  assert.equal(log.at(-1), 'unregister')
  assert.equal(requests.length, 0)
  push.permission = async () => 'denied'
  await remote.sync('account-a', true)
  assert.equal(log.at(-1), 'unregister')
})

test('本机空间不足时拒绝新增通知，撤回操作仍然取消现有提醒和远端令牌', async (t) => {
  let full = false
  let data = ''
  temporary(t, 'localStorage', {
    getItem: () => data,
    setItem: (_key: string, value: string) => {
      if (full) throw Error('full')
      data = value
    },
    removeItem: () => {
      data = ''
    },
  })
  const { local, cancelled, schedule } = simulator()
  const { push, log } = pushHarness()
  const requests: string[] = []
  const device = new Device({ ...fake, local, push }, async (req, account) => {
    requests.push(req.method + ':' + account)
  })
  const p = fresh()
  card(p, Date.now() + day)
  device.committed(p)
  await device.syncLocal({ kind: 'review', enabled: true })
  await device.remote!.sync('account-a', true)
  full = true
  await device.syncLocal({ kind: 'review', enabled: false })
  const off = device.remote!.sync('account-a', false)
  await device.remote!.sync('account-a')
  await off
  assert.equal(cancelled.length, 1)
  assert.deepEqual(requests, ['DELETE:account-a'])
  assert.equal(log.at(-1), 'unregister')
  assert.equal(data, '')
  await device.syncLocal({ kind: 'review', enabled: true })
  await device.remote!.sync('account-a', true)
  assert.equal(schedule.length, 1)
  assert.equal(log.at(-1), 'unregister')
})
