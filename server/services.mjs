import { createRequire } from 'node:module'
import { resolve, relative, isAbsolute, dirname, sep } from 'node:path'
import { mkdirSync, realpathSync, existsSync } from 'node:fs'
import { createPilotService } from './pilot.mjs'
import { createAccounts } from './accounts.mjs'
import { createCoachService } from './coach.mjs'
import { createPronunciationService } from './pronunciation.mjs'

const fail = (status, error) => ({ status, body: { error } })
const maxima = {
  'pilot/record': 32 * 1024,
  'account/new': 512,
  'account/login': 512,
  'account/logout': 32,
  'account/revoke': 256,
  'account/delete': 512,
  'save/read': 128,
  save: 11 * 1024 * 1024,
  'push/device': 6 * 1024,
  'coach/writing': 32 * 1024,
  'pronunciation/assess': 2 * 1024 * 1024,
  'speech/clip': 512,
}
const rate = (threshold, period = 60000) => {
  const counts = new Map()
  return (key, at) => {
    const old = counts.get(key)
    if (old && old.until > at) return ++old.calls <= threshold
    if (counts.size >= 4096) {
      for (const [id, v] of counts) if (v.until <= at) counts.delete(id)
      if (counts.size >= 4096) return false
    }
    counts.set(key, { calls: 1, until: at + period })
    return true
  }
}
const quota = (value, fallback) =>
  value === undefined ? fallback : /^\d{1,6}$/.test(value) ? Number(value) : 0
export function createServices(db, options = {}) {
  const env = options.env ?? process.env
  const pilot = createPilotService(db),
    accounts = createAccounts(db)
  const coach = options.coach ?? createCoachService({ env })
  const pronunciation =
    options.pronunciation ??
    createPronunciationService({
      endpoint: env.AZURE_SPEECH_ENDPOINT ?? '',
      key: env.AZURE_SPEECH_KEY ?? '',
    })
  const cloud = env.HIYORI_CLOUD !== '0'
  const limits = {
    personal: quota(env.HIYORI_CALLS_PER_USER, 12),
    global: quota(env.HIYORI_CALLS_PER_DAY, 100),
  }
  const paid = cloud && limits.global > 0 && limits.personal > 0
  const features = {
    pilot: env.HIYORI_PILOT !== '0',
    cloud,
    coach: paid && coach.enabled,
    pronunciation: paid && pronunciation.enabled,
    push: cloud && env.HIYORI_PUSH === '1',
    speech: !!options.speech,
  }
  const capabilities = Object.keys(features)
    .filter((k) => features[k])
    .join(',')
  const allow = rate(240),
    signup = rate(60),
    limitAI = rate(4),
    limitSave = rate(30)
  function purge(now = Date.now()) {
    const a = pilot.purge(now)
    const b = accounts.purge(now)
    if (db.dialect === 'postgres') return Promise.all([a, b])
  }
  let nextPurge = 0
  async function handle({ path, method, body, authorization, now = Date.now(), source = 'local' }) {
    if (!Object.hasOwn(maxima, path)) return fail(404, 'route')
    const group = path.split('/')[0]
    const feature = group === 'account' || group === 'save' ? 'cloud' : group
    if (!features[feature]) return fail(503, 'disabled')
    if (!allow(source, now)) return fail(429, 'rate')
    if (now >= nextPurge) {
      await purge(now)
      nextPurge = now + 3600000
    }
    if (group === 'speech') return options.speech.handle({ method, body, authorization })
    if (group === 'pilot') return pilot.handle({ method, path, body, authorization, now })
    if (group === 'account' && method === 'POST' && !signup(source, now)) return fail(429, 'rate')
    if (group === 'save' && method === 'PUT' && !limitSave(source, now)) return fail(429, 'rate')
    if (group === 'coach' || group === 'pronunciation') {
      if (method !== 'POST') return fail(405, 'method')
      const access = await accounts.identify(authorization, now)
      if (!access) return fail(401, 'login')
      if (
        !limitAI(access.owner, now) ||
        !(await accounts.reserve(access.owner, group, now, limits.personal, limits.global))
      )
        return fail(429, 'quota')
      return (group === 'coach' ? coach : pronunciation).handle({ method, path, body })
    }
    return accounts.handle({ method, path, body, authorization, now })
  }
  return { features, capabilities, handle, summary: pilot.summary, purge }
}

const nativeOrigins = ['capacitor://localhost', 'https://localhost']
const reply = (res, status, body) => {
  if (res.writableEnded || res.destroyed) return
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(status === 204 ? undefined : JSON.stringify(body))
}
// Only an explicitly trusted reverse proxy can supply a client address.
// No browser cookies, raw HTTP bodies, pilot identifiers or keys in logs.
export function apiHandler(services, { origin, proxy = false, native = false } = {}) {
  const origins = new Set(
    [...(Array.isArray(origin) ? origin : [origin]), ...(native ? nativeOrigins : [])].filter(Boolean),
  )
  return async function respond(req, res) {
    const { method, headers } = req
    const refuse = (status, name) => reply(res, status, { error: name })
    try {
      if (!req.url.startsWith('/api/')) return refuse(404, 'route')
      const path = req.url.slice(5)
      if (!Object.hasOwn(maxima, path)) return refuse(404, 'route')
      const max = maxima[path]
      if (headers.origin) {
        if (!origins.has(headers.origin)) return refuse(403, 'origin')
        res.setHeader('Vary', 'Origin')
        res.setHeader('Access-Control-Allow-Origin', headers.origin)
      } else if (headers['sec-fetch-site'] === 'cross-site') return refuse(403, 'origin')
      if (method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
        return reply(res, 204)
      }
      if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) return refuse(405, 'method')
      if (headers['content-encoding'] || Number(headers['content-length']) > max)
        return refuse(413, 'size')
      let size = 0
      const chunks = []
      for await (const data of req) {
        size += data.length
        if (size > max) {
          res.setHeader('Connection', 'close')
          return refuse(413, 'size')
        }
        chunks.push(data)
      }
      let body
      if (size) {
        if (
          method === 'GET' ||
          !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(headers['content-type'] ?? '')
        )
          return refuse(415, 'json')
        try {
          body = JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(Buffer.concat(chunks)))
        } catch {
          return refuse(400, 'json')
        }
      }
      const source = (proxy ? headers['x-real-ip'] : undefined) || req.socket.remoteAddress || 'unknown'
      const result = await services.handle({
        path,
        method,
        body,
        authorization: headers.authorization,
        source,
      })
      if (path === 'speech/clip' && result.status === 200 && Buffer.isBuffer(result.body)) {
        if (res.destroyed || res.writableEnded) return
        res.writeHead(200, {
          'Content-Type': 'audio/wav',
          'Content-Length': result.body.length,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Hiyori-Speech-Cache': result.cached ? 'hit' : 'miss',
        })
        res.end(result.body)
        return
      }
      reply(res, result.status, result.body)
    } catch {
      return refuse(500, 'service')
    }
  }
}
export function openServiceFile(file = process.env.HIYORI_DB) {
  if (!file) throw Error('请将 HIYORI_DB 指向课件目录之外的 SQLite 文件。')
  const path = resolve(file)
  const inside = (dir, child) => {
    const rel = relative(dir, child)
    return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel)
  }
  function check(candidate) {
    for (const dir of ['public', 'release', 'dist', 'mobile/www', 'mobile/dist']) {
      if (inside(existsSync(dir) ? realpathSync(dir) : resolve(dir), candidate))
        throw Error('数据库不能放进可分发目录。')
    }
  }
  check(path)
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  check(
    existsSync(path)
      ? realpathSync(path)
      : resolve(realpathSync(dirname(path)), path.slice(dirname(path).length + 1)),
  )
  const mask = process.umask(0o077)
  try {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
    const db = new DatabaseSync(path)
    db.exec(
      'PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA secure_delete=ON;PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;',
    )
    return db
  } finally {
    process.umask(mask)
  }
}
