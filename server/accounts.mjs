import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'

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
  db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;')
  db.exec(dbInit)
  const statement = (sql) => db.prepare(sql)
  const find = statement('SELECT id,version FROM accounts WHERE proof=?')
  const login = statement('SELECT owner FROM sessions WHERE secret=? AND expires>?')
  const snapshot = statement('SELECT version,changed,op,checksum FROM accounts WHERE id=?')
  const files = statement('SELECT slot,cipher FROM parts WHERE owner=? AND version>? ORDER BY slot')
  const sizes = statement('SELECT slot,length(cipher) AS size FROM parts WHERE owner=?')
  const write = statement(
    'INSERT INTO parts VALUES(?,?,?,?) ON CONFLICT(owner,slot) DO UPDATE SET version=excluded.version,cipher=excluded.cipher',
  )
  const bump = statement(
    'UPDATE accounts SET version=version+1, changed=?,op=?,checksum=? WHERE id=? AND version=?',
  )
  const expire = statement('DELETE FROM sessions WHERE expires<=?')
  const cleanUsage = statement('DELETE FROM usage WHERE stamp<?')
  function purge(now = Date.now()) {
    expire.run(now)
    cleanUsage.run(Math.floor(now / day) - 1)
  }
  function transact(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  function identify(authorization, now = Date.now()) {
    const value = typeof authorization === 'string' && /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization)
    if (!value) return
    const secret = digest(value[1]),
      owner = login.get(secret, now)?.owner
    if (owner) return { owner, secret }
  }
  const count = statement('SELECT used FROM usage WHERE owner=? AND kind=? AND stamp=?')
  const add = statement(
    'INSERT INTO usage VALUES(?,?,?,1) ON CONFLICT(owner,kind,stamp) DO UPDATE SET used=used+1',
  )
  // A global cap also bounds spend across new accounts. Invalid or interrupted
  // calls consume one attempt, so an upstream timeout cannot bypass the cap.
  function reserve(owner, kind, now, personal, global) {
    const stamp = Math.floor(now / day)
    return transact(() => {
      if (
        (count.get(owner, kind, stamp)?.used ?? 0) >= personal ||
        (count.get('*', kind, stamp)?.used ?? 0) >= global
      )
        return false
      add.run(owner, kind, stamp)
      add.run('*', kind, stamp)
      return true
    })
  }
  function run({ method, path, body, authorization, now = Date.now() }) {
    if (path === 'account/new' || path === 'account/login') {
      if (method !== 'POST') return invalidMethod()
      if (!signIn.safeParse(body).success || authorization) return bad()
      const hash = digest(body.proof)
      let row = find.get(hash)
      if (path === 'account/new') {
        if (row) return conflict()
        const id = randomBytes(16).toString('base64url')
        statement('INSERT INTO accounts(id,proof,changed) VALUES(?,?,?)').run(id, hash, now)
        row = { id, version: 0 }
      }
      if (!row) return denied()
      const value = token(),
        revoke = token(),
        expires = now + sessionLife
      statement('INSERT INTO sessions VALUES(?,?,?)').run(digest(value), row.id, expires)
      statement('INSERT INTO revocations VALUES(?,?)').run(digest(revoke), digest(value))
      statement(
        'DELETE FROM sessions WHERE secret IN (SELECT secret FROM sessions WHERE owner=? ORDER BY expires DESC,rowid DESC LIMIT -1 OFFSET 10)',
      ).run(row.id)
      return ok({ account: row.id, token: value, revoke, version: row.version, expires })
    }
    if (path === 'account/revoke') {
      if (method !== 'DELETE') return invalidMethod()
      if (authorization || !z.strictObject({ receipt: proof }).safeParse(body).success) return bad()
      statement(
        'DELETE FROM sessions WHERE secret=(SELECT session FROM revocations WHERE credential=?)',
      ).run(digest(body.receipt))
      return ok({ ok: true })
    }
    const access = identify(authorization, now)
    if (!access) return denied()
    const { owner, secret } = access
    if (path === 'account/logout') {
      if (method !== 'DELETE') return invalidMethod()
      statement('DELETE FROM sessions WHERE secret=?').run(secret)
      return ok({ ok: true })
    }
    if (path === 'account/delete') {
      if (method !== 'DELETE') return invalidMethod()
      if (!signIn.safeParse(body).success || find.get(digest(body.proof))?.id !== owner)
        return fail(403, 'proof')
      statement('DELETE FROM accounts WHERE id=?').run(owner)
      statement('DELETE FROM usage WHERE owner=?').run(owner)
      return ok({ ok: true })
    }
    if (path === 'push/device') {
      if (method === 'DELETE') {
        if (!device.safeParse(body).success) return bad()
        statement(
          'DELETE FROM devices WHERE installation=? AND session IN (SELECT secret FROM sessions WHERE owner=?)',
        ).run(body.installation, owner)
        return ok({ ok: true })
      }
      if (method !== 'PUT') return invalidMethod()
      if (!registration.safeParse(body).success) return bad()
      const { installation, platform, token: value } = body
      if (platform === 'ios' && !/^(?:[0-9a-fA-F]{2})+$/.test(value)) return bad()
      statement('DELETE FROM devices WHERE installation<>? AND (token=? OR session=?)').run(
        installation,
        value,
        secret,
      )
      statement(
        'INSERT INTO devices VALUES(?,?,?,?,?) ON CONFLICT(installation) DO UPDATE SET token=excluded.token,session=excluded.session,platform=excluded.platform,updated=excluded.updated',
      ).run(secret, platform, installation, value, now)
      return ok({ ok: true })
    }
    if (path !== 'save' && path !== 'save/read') return fail(404, 'route')
    const info = snapshot.get(owner)
    const version = info.version
    if (path === 'save/read' || method === 'GET') {
      if (path === 'save/read' && method !== 'POST') return invalidMethod()
      if (path === 'save/read' && !read.safeParse(body).success) return bad()
      const since = path === 'save/read' ? body.since : 0
      if (since > version) return conflict()
      return ok({ version, at: info.changed, parts: files.all(owner, since).map((row) => ({ ...row })) })
    }
    if (method !== 'PUT') return invalidMethod()
    if (!changes.safeParse(body).success) return bad()
    const { change, parts } = body
    const hash = digest(JSON.stringify(body))
    if (info.op === change) return info.checksum === hash ? ok({ version, at: info.changed }) : conflict()
    if (body.version !== version) return conflict()
    if (new Set(parts.map((p) => p.slot)).size !== parts.length) return bad()
    const totals = new Map(sizes.all(owner).map((v) => [v.slot, v.size]))
    for (const part of parts) totals.set(part.slot, part.cipher.length)
    if ([...totals.values()].reduce((a, b) => a + b, 0) > limit) return fail(413, 'quota')
    if (!bump.run(now, change, hash, owner, version).changes) return conflict()
    for (const part of parts) write.run(owner, part.slot, version + 1, part.cipher)
    return ok({ version: version + 1, at: now })
  }
  return { purge, identify, reserve, handle: (req) => transact(() => run(req)) }
}
