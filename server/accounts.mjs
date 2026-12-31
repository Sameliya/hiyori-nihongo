import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { queryPlan } from './sql.mjs'

const day = 86_400_000
const sessionLife = day * 30
const token = () => randomBytes(32).toString('base64url')
const digest = (s) => createHash('sha256').update(s).digest('hex')
const proof = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
const signIn = z.strictObject({ proof })
const revision = z
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER - 1)
const uuid = z.uuid()
const device = z.strictObject({ installation: uuid })
const registration = device.extend({
  platform: z.enum(['ios', 'android']),
  token: z.string().regex(/^[A-Za-z0-9:/_+=.-]{16,4096}$/),
})
const slots = 64
const limit = 10 * 1024 * 1024
const read = z.strictObject({ since: revision })
const changes = z.strictObject({
  version: revision,
  change: uuid,
  parts: z
    .array(
      z.strictObject({
        slot: z.int().min(0).lt(slots),
        cipher: z
          .string()
          .min(40)
          .max(limit)
          .regex(/^[a-zA-Z0-9+/]+=*$/),
      }),
    )
    .min(1)
    .max(slots),
})
const ok = (body) => ({ status: 200, body })
const fail = (status, error) => ({ status, body: { error } })
const bad = () => fail(400, 'invalid')
const denied = () => fail(401, 'login')
const conflict = () => fail(409, 'conflict')
const invalidMethod = () => fail(405, 'method')
const dbInit = `
 CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY, proof TEXT UNIQUE NOT NULL, version INTEGER NOT NULL DEFAULT 0,
  changed INTEGER NOT NULL, op TEXT, checksum TEXT
 ) STRICT;
 CREATE TABLE IF NOT EXISTS sessions (
  secret TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, expires INTEGER NOT NULL
 ) STRICT;
 CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner,expires);
 CREATE INDEX IF NOT EXISTS expires ON sessions(expires);
 CREATE TABLE IF NOT EXISTS revocations (
  credential TEXT PRIMARY KEY, session TEXT UNIQUE NOT NULL REFERENCES sessions(secret) ON DELETE CASCADE
 ) STRICT;
 CREATE TABLE IF NOT EXISTS parts (
  owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, slot INTEGER NOT NULL,
  version INTEGER NOT NULL, cipher TEXT NOT NULL, PRIMARY KEY(owner,slot)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS devices (
  session TEXT NOT NULL REFERENCES sessions(secret) ON DELETE CASCADE,
  platform TEXT NOT NULL, installation TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL,
  updated INTEGER NOT NULL
 ) STRICT;
 CREATE TABLE IF NOT EXISTS usage (
  owner TEXT NOT NULL, kind TEXT NOT NULL, stamp INTEGER NOT NULL, used INTEGER NOT NULL,
  PRIMARY KEY(owner,kind,stamp)
 ) STRICT;
`
export function createAccounts(db) {
  const postgres = db.dialect === 'postgres'
  if (!postgres) {
    db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;')
    db.exec(dbInit)
  }
  const statement = (sql) => db.prepare(sql)
  const find = statement('SELECT id,version FROM accounts WHERE proof=?')
  const create = statement('INSERT INTO accounts(id,proof,changed) VALUES(?,?,?)')
  const issue = statement('INSERT INTO sessions(secret,owner,expires) VALUES(?,?,?)')
  const receipt = statement('INSERT INTO revocations(credential,session) VALUES(?,?)')
  // For sessions with the same expiry, retain the ten most recent logins.
  const trim = statement(
    `DELETE FROM sessions WHERE secret IN (
      SELECT secret FROM sessions WHERE owner=? ORDER BY expires DESC,
      ${postgres ? 'login_order DESC' : 'rowid DESC LIMIT -1'} OFFSET 10
    )`,
  )
  const login = statement('SELECT owner FROM sessions WHERE secret=? AND expires>?')
  const revokeSession = statement(
    'DELETE FROM sessions WHERE secret=(SELECT session FROM revocations WHERE credential=?)',
  )
  const logout = statement('DELETE FROM sessions WHERE secret=?')
  const erase = statement('DELETE FROM accounts WHERE id=?')
  const eraseUsage = statement('DELETE FROM usage WHERE owner=?')
  const unregister = statement(
    'DELETE FROM devices WHERE installation=? AND session IN (SELECT secret FROM sessions WHERE owner=?)',
  )
  const unbind = statement('DELETE FROM devices WHERE installation<>? AND (token=? OR session=?)')
  const register = statement(
    'INSERT INTO devices(session,platform,installation,token,updated) VALUES(?,?,?,?,?) ON CONFLICT(installation) DO UPDATE SET token=excluded.token,session=excluded.session,platform=excluded.platform,updated=excluded.updated',
  )
  const snapshot = statement('SELECT version,changed,op,checksum FROM accounts WHERE id=?')
  const files = statement('SELECT slot,cipher FROM parts WHERE owner=? AND version>? ORDER BY slot')
  const sizes = statement('SELECT slot,length(cipher) AS size FROM parts WHERE owner=?')
  const write = statement(
    'INSERT INTO parts(owner,slot,version,cipher) VALUES(?,?,?,?) ON CONFLICT(owner,slot) DO UPDATE SET version=excluded.version,cipher=excluded.cipher',
  )
  const bump = statement(
    'UPDATE accounts SET version=version+1, changed=?,op=?,checksum=? WHERE id=? AND version=?',
  )
  const expire = statement('DELETE FROM sessions WHERE expires<=?')
  const cleanUsage = statement('DELETE FROM usage WHERE stamp<?')
  function purge(now = Date.now()) {
    return queryPlan(db, function* () {
      yield expire.run(now)
      yield cleanUsage.run(Math.floor(now / day) - 1)
    })
  }
  function* identifySession(authorization, now) {
    const value = typeof authorization === 'string' && /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization)
    if (!value) return
    const secret = digest(value[1])
    const owner = (yield login.get(secret, now))?.owner
    if (owner) return { owner, secret }
  }
  function identify(authorization, now = Date.now()) {
    return queryPlan(
      db,
      function* () {
        return yield* identifySession(authorization, now)
      },
      { readOnly: true },
    )
  }
  const count = statement('SELECT used FROM usage WHERE owner=? AND kind=? AND stamp=?')
  const add = statement(
    'INSERT INTO usage(owner,kind,stamp,used) VALUES(?,?,?,1) ON CONFLICT(owner,kind,stamp) DO UPDATE SET used=usage.used+1',
  )
  // A global cap also bounds spend across new accounts. Invalid or interrupted
  // calls consume one attempt, so an upstream timeout cannot bypass the cap.
  function reserve(owner, kind, now, personal, global) {
    const stamp = Math.floor(now / day)
    return queryPlan(db, function* () {
      if (
        ((yield count.get(owner, kind, stamp))?.used ?? 0) >= personal ||
        ((yield count.get('*', kind, stamp))?.used ?? 0) >= global
      )
        return false
      yield add.run(owner, kind, stamp)
      yield add.run('*', kind, stamp)
      return true
    })
  }
  function* run({ method, path, body, authorization, now = Date.now() }) {
    if (path === 'account/new' || path === 'account/login') {
      if (method !== 'POST') return invalidMethod()
      if (!signIn.safeParse(body).success || authorization) return bad()
      const hash = digest(body.proof)
      let row = yield find.get(hash)
      if (path === 'account/new') {
        if (row) return conflict()
        const id = randomBytes(16).toString('base64url')
        yield create.run(id, hash, now)
        row = { id, version: 0 }
      }
      if (!row) return denied()
      const value = token(),
        revoke = token(),
        secret = digest(value),
        expires = now + sessionLife
      yield issue.run(secret, row.id, expires)
      yield receipt.run(digest(revoke), secret)
      yield trim.run(row.id)
      return ok({ account: row.id, token: value, revoke, version: row.version, expires })
    }
    if (path === 'account/revoke') {
      if (method !== 'DELETE') return invalidMethod()
      if (authorization || !z.strictObject({ receipt: proof }).safeParse(body).success) return bad()
      yield revokeSession.run(digest(body.receipt))
      return ok({ ok: true })
    }
    const access = yield* identifySession(authorization, now)
    if (!access) return denied()
    const { owner, secret } = access
    if (path === 'account/logout') {
      if (method !== 'DELETE') return invalidMethod()
      yield logout.run(secret)
      return ok({ ok: true })
    }
    if (path === 'account/delete') {
      if (method !== 'DELETE') return invalidMethod()
      if (!signIn.safeParse(body).success || (yield find.get(digest(body.proof)))?.id !== owner)
        return fail(403, 'proof')
      yield erase.run(owner)
      yield eraseUsage.run(owner)
      return ok({ ok: true })
    }
    if (path === 'push/device') {
      if (method === 'DELETE') {
        if (!device.safeParse(body).success) return bad()
        yield unregister.run(body.installation, owner)
        return ok({ ok: true })
      }
      if (method !== 'PUT') return invalidMethod()
      if (!registration.safeParse(body).success) return bad()
      const { installation, platform, token: value } = body
      if (platform === 'ios' && !/^(?:[0-9a-fA-F]{2})+$/.test(value)) return bad()
      yield unbind.run(installation, value, secret)
      yield register.run(secret, platform, installation, value, now)
      return ok({ ok: true })
    }
    if (path !== 'save' && path !== 'save/read') return fail(404, 'route')
    const info = yield snapshot.get(owner)
    const version = info.version
    if (path === 'save/read' || method === 'GET') {
      if (path === 'save/read' && method !== 'POST') return invalidMethod()
      if (path === 'save/read' && !read.safeParse(body).success) return bad()
      const since = path === 'save/read' ? body.since : 0
      if (since > version) return conflict()
      const rows = yield files.all(owner, since)
      return ok({ version, at: info.changed, parts: rows.map((row) => ({ ...row })) })
    }
    if (method !== 'PUT') return invalidMethod()
    if (!changes.safeParse(body).success) return bad()
    const { change, parts } = body
    const hash = digest(JSON.stringify(body))
    if (info.op === change) return info.checksum === hash ? ok({ version, at: info.changed }) : conflict()
    if (body.version !== version) return conflict()
    if (new Set(parts.map((p) => p.slot)).size !== parts.length) return bad()
    const stored = yield sizes.all(owner)
    const totals = new Map(stored.map((v) => [v.slot, v.size]))
    for (const part of parts) totals.set(part.slot, part.cipher.length)
    if ([...totals.values()].reduce((a, b) => a + b, 0) > limit) return fail(413, 'quota')
    if (!(yield bump.run(now, change, hash, owner, version)).changes) return conflict()
    for (const part of parts) yield write.run(owner, part.slot, version + 1, part.cipher)
    return ok({ version: version + 1, at: now })
  }
  function handle(req) {
    const readOnly = req.path === 'save/read' || (req.path === 'save' && req.method === 'GET')
    return queryPlan(
      db,
      function* () {
        return yield* run(req)
      },
      { readOnly },
    )
  }
  return { purge, identify, reserve, handle }
}
