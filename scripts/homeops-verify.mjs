// Live integration test. Uses two independent ordinary connections, one
// disposable account and one anonymous report. Never sends a notification.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { createAccounts } from '../server/accounts.mjs'
import { createPilotService } from '../server/pilot.mjs'
import { queryPlan } from '../server/sql.mjs'
import { openDatabase } from '../server/runtime.mjs'
import { enroll, optIn, wireReport } from '../src/pilot/metrics.ts'
import { issue } from '../src/pilot/records.ts'

async function verify() {
  const first = await openDatabase('homeops')
  const second = await openDatabase('homeops').catch(async (err) => {
    await first.close()
    throw err
  })
  const a = createAccounts(first),
    b = createAccounts(second)
  const now = Date.now()
  const request = (service, path, method, body, authorization) =>
    service.handle({ path, method, body, authorization, now })
  const credentials = { proof: randomBytes(32).toString('base64url') }
  const pilot = createPilotService(first)
  const learner = enroll({ drafts: {} }, 'beginner', now, 'UTC', randomUUID())
  optIn(learner, await issue())
  learner.version++
  const report = wireReport(learner, now)
  const hash = (value) => createHash('sha256').update(value).digest('hex')
  let identity
  try {
    // No business data is printed, including on an assertion failure.
    const logins = await Promise.all([a, b].map((db) => request(db, 'account/new', 'POST', credentials)))
    identity = logins.find((r) => r.status === 200)?.body
    assert.deepEqual(logins.map((r) => r.status).sort(), [200, 409])
    const auth = 'Bearer ' + identity.token
    const login = await request(b, 'account/login', 'POST', credentials)
    assert.equal(login.status, 200)
    assert.ok(login.body.account === identity.account)
    const other = 'Bearer ' + login.body.token
    const change = (slot) => ({
      version: 0,
      change: randomUUID(),
      parts: [{ slot, cipher: randomBytes(64).toString('base64') }],
    })
    const changes = [change(0), change(63)]
    const writes = await Promise.all(
      [a, b].map((db, i) => request(db, 'save', 'PUT', changes[i], i ? other : auth)),
    )
    assert.deepEqual(writes.map((r) => r.status).sort(), [200, 409])
    const winner = changes[writes.findIndex((r) => r.status === 200)]
    const retry = await request(b, 'save', 'PUT', winner, other)
    assert.equal(retry.status, 200)
    assert.equal(retry.body.version, 1)
    const received = await request(a, 'save/read', 'POST', { since: 0 }, auth)
    assert.ok(
      received.status === 200 &&
        received.body.parts.length === 1 &&
        received.body.parts[0].cipher === winner.parts[0].cipher,
    )
    const next = await request(b, 'save/read', 'POST', { since: 1 }, other)
    assert.ok(next.status === 200 && !next.body.parts.length)
    const device = {
      platform: 'android',
      installation: randomUUID(),
      token: randomBytes(2400).toString('base64'),
    }
    assert.equal((await request(b, 'push/device', 'PUT', device, other)).status, 200)
    assert.equal(
      (await request(a, 'account/revoke', 'DELETE', { receipt: login.body.revoke })).status,
      200,
    )
    assert.equal((await request(b, 'save', 'GET', undefined, other)).status, 401)
    const post = () => request(pilot, 'pilot/record', 'POST', report, 'Bearer ' + learner.upload.write)
    assert.equal((await post()).status, 200)
    assert.equal((await post()).status, 200)
    assert.equal(
      (await request(pilot, 'pilot/record', 'DELETE', undefined, 'Bearer ' + learner.upload.erase))
        .status,
      200,
    )
    assert.equal((await post()).status, 410)
    const mark = randomUUID()
    const sentinel = Error('expected rollback')
    await assert.rejects(
      queryPlan(first, function* () {
        yield first.prepare('INSERT INTO usage(owner,kind,stamp,used) VALUES(?,?,0,1)').run(mark, 'test')
        throw sentinel
      }),
      (err) => err === sentinel,
    )
    assert.ok(
      !(await queryPlan(
        second,
        function* () {
          return yield second.prepare('SELECT 1 FROM usage WHERE owner=?').get(mark)
        },
        { readOnly: true },
      )),
    )
  } finally {
    try {
      if (identity)
        assert.equal(
          (await request(a, 'account/delete', 'DELETE', credentials, 'Bearer ' + identity.token)).status,
          200,
        )
      await queryPlan(first, function* () {
        // Only the test's own random enrollment and erasure receipt are in scope.
        yield first
          .prepare('DELETE FROM pilot_records WHERE id=? AND writer=?')
          .run(report.id, hash(learner.upload.write))
        yield first.prepare('DELETE FROM pilot_erased WHERE id=?').run(hash(learner.upload.erase))
        if (identity) {
          const row = yield first
            .prepare('SELECT count(*) AS n FROM accounts WHERE id=?')
            .get(identity.account)
          assert.equal(row.n, 0)
        }
      })
    } finally {
      await Promise.all([first.close(), second.close()])
    }
  }
}
try {
  await verify()
  console.log('通过账号登录、跨进程并发保存、幂等、设备撤销、内测退出、事务回滚和测试数据清理。')
} catch (error) {
  console.error(
    '应用账号联调未通过。请检查迁移和连接。',
    error.stack
      ?.split('\n')
      .find((s) => s.includes('at verify ('))
      ?.trim() ?? '',
  )
  process.exitCode = 1
}
