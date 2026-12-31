// No production examples, demo rows, HTTP summary endpoint or learner account
// identifiers. The host owns same-origin access, body limits and rate limits.
import { createHash } from 'node:crypto'
import { uploadSchema, follows } from './pilot-fields.mjs'
import { summarizeOnline } from './pilot-summary.mjs'
import { queryPlan } from './sql.mjs'

const minute = 60_000,
  day = 1440 * minute
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex')
const reply = (status, error) => ({ status, body: { error } })
const ack = (revision) => ({ status: 200, body: { ok: true, revision } })
const nowValid = (n) => Number.isSafeInteger(n) && n >= 0 && n < 8640000000000000 - 60 * day
export function createPilotService(db) {
  if (db.dialect !== 'postgres')
    db.exec(`
 CREATE TABLE IF NOT EXISTS pilot_records (
   id TEXT PRIMARY KEY, writer TEXT UNIQUE NOT NULL,
   registered INTEGER NOT NULL, anchor INTEGER NOT NULL, expires INTEGER NOT NULL,
   revision INTEGER NOT NULL, payload TEXT NOT NULL
 ) STRICT;
 CREATE TABLE IF NOT EXISTS pilot_erased (
   id TEXT PRIMARY KEY, expires INTEGER NOT NULL
 ) STRICT;
 CREATE INDEX IF NOT EXISTS pilot_expires ON pilot_records(expires);
 CREATE INDEX IF NOT EXISTS pilot_erased_expires ON pilot_erased(expires);
 `)
  const remove = db.prepare('DELETE FROM pilot_records WHERE id=?')
  const revoked = db.prepare('SELECT 1 FROM pilot_erased WHERE id=?')
  const remember = db.prepare(
    'INSERT INTO pilot_erased(id,expires) VALUES(?,?) ON CONFLICT(id) DO NOTHING',
  )
  const find = db.prepare('SELECT * FROM pilot_records WHERE id=?')
  const writerExists = db.prepare('SELECT 1 FROM pilot_records WHERE writer=?')
  const insert = db.prepare(
    'INSERT INTO pilot_records(id,writer,registered,anchor,expires,revision,payload) VALUES(?,?,?,?,?,?,?)',
  )
  const update = db.prepare('UPDATE pilot_records SET revision=?,payload=? WHERE id=?')
  const live = db.prepare('SELECT anchor,payload FROM pilot_records WHERE registered<=? AND expires>?')
  const expireRows = db.prepare('DELETE FROM pilot_records WHERE expires<=?')
  const expireRevocations = db.prepare('DELETE FROM pilot_erased WHERE expires<=?')
  function* removeExpired(now) {
    yield expireRows.run(now)
    yield expireRevocations.run(now)
  }
  function purge(now = Date.now()) {
    if (!nowValid(now)) throw Error('无效的清理时间')
    return queryPlan(db, function* () {
      yield* removeExpired(now)
    })
  }
  function summary(now = Date.now()) {
    if (!nowValid(now)) throw Error('无效的汇总时间')
    return queryPlan(
      db,
      function* () {
        const rows = yield live.all(now, now)
        return summarizeOnline(
          rows.map(({ anchor, payload }) => ({ anchor, data: JSON.parse(payload) })),
          now,
        )
      },
      { readOnly: true },
    )
  }
  function* write(secret, report, now) {
    const id = report.id
    if (secret === id) return reply(403, 'credential')
    if (yield revoked.get(id)) return reply(410, 'withdrawn')
    const old = yield find.get(id)
    if (old && old.writer !== secret) return reply(403, 'credential')
    // Omit the receipt ID from the payload. The anonymous key only exists as
    // a table index, unrelated to the manual export's per-enrollment UUID.
    const { id: _, ...data } = report
    const serialized = JSON.stringify(data)
    if (!old) {
      if (yield writerExists.get(secret)) return reply(409, 'duplicate')
      const anchor = now - data.elapsed * minute
      yield insert.run(
        id,
        secret,
        now,
        anchor,
        anchor + data.cutoffs[4] * minute + 15 * day,
        data.revision,
        serialized,
      )
    } else {
      if (data.revision < old.revision) return ack(old.revision)
      const prev = JSON.parse(old.payload)
      if (data.revision === old.revision) {
        const same = JSON.stringify({ ...data, elapsed: prev.elapsed }) === old.payload
        return same ? ack(old.revision) : reply(409, 'conflict')
      }
      if (now >= old.expires - 8 * day) return reply(410, 'expired')
      // Rounding a timestamp to minutes accounts for at most one minute.
      if (data.elapsed * minute > now - old.anchor + 2 * minute || !follows(prev, data))
        return reply(409, 'conflict')
      yield update.run(data.revision, serialized, id)
    }
    return ack(data.revision)
  }
  function handle({ method, path, body, authorization, now = Date.now() }) {
    if (path !== 'pilot/record') return reply(404, 'route')
    if (!['POST', 'DELETE'].includes(method)) return reply(405, 'method')
    if (!nowValid(now)) return reply(400, 'clock')
    const token = typeof authorization === 'string' && /^Bearer ([a-f0-9]{64})$/.exec(authorization)
    if (!token) return reply(401, 'credential')
    const secret = sha(token[1])
    let report
    if (method === 'POST') {
      const result = uploadSchema.safeParse(body)
      if (!result.success) return reply(400, 'record')
      report = result.data
    } else if (
      body != null &&
      (typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length)
    )
      return reply(400, 'record')
    return queryPlan(db, function* () {
      yield* removeExpired(now)
      if (method === 'DELETE') {
        // A late first POST must not recreate a participant after withdrawal.
        // A tombstone stores only the erasure digest and a short expiry.
        yield remove.run(secret)
        yield remember.run(secret, now + 38 * day)
        return { status: 200, body: { ok: true, deleted: true } }
      }
      return yield* write(secret, report, now)
    })
  }
  return { handle, summary, purge }
}
