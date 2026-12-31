import { connect } from 'node:http2'
import { queryPlan } from './sql.mjs'

const day = 86400000
const message = { title: '日和日语', body: '打开今日复习，看看今天想练哪一句。' }
const bearer = (v) => typeof v === 'string' && /^[A-Za-z0-9._~+\/-]{20,8192}=*$/.test(v)
const topic = (v) => typeof v === 'string' && /^[A-Za-z][\w-]*(?:\.[A-Za-z][\w-]*)+$/.test(v)
const project = (v) => typeof v === 'string' && /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(v)
export function providerRequest(platform, token, env = process.env) {
  if (platform === 'ios') {
    const { HIYORI_APNS_ENV: environment, HIYORI_APNS_TOKEN: credential, HIYORI_APP_ID: id } = env
    if (
      !['sandbox', 'production'].includes(environment) ||
      !bearer(credential) ||
      !topic(id) ||
      !/^(?:[\da-fA-F]{2}){8,2048}$/.test(token)
    )
      return
    return {
      platform,
      origin:
        environment === 'sandbox' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com',
      path: '/3/device/' + token,
      headers: {
        'apns-topic': id,
        'apns-push-type': 'alert',
        'apns-priority': '5',
        'apns-expiration': '0',
        'apns-collapse-id': 'hiyori-review',
        authorization: 'bearer ' + credential,
      },
      body: { aps: { alert: message }, route: 'today' },
    }
  }
  if (platform === 'android') {
    const { HIYORI_FCM_PROJECT: id, HIYORI_FCM_ACCESS_TOKEN: credential } = env
    if (!project(id) || !bearer(credential) || !/^[A-Za-z0-9:/_+=.-]{16,4096}$/.test(token)) return
    return {
      platform,
      origin: 'https://fcm.googleapis.com',
      path: '/v1/projects/' + id + '/messages:send',
      headers: { authorization: 'Bearer ' + credential, 'content-type': 'application/json' },
      body: {
        message: {
          token,
          notification: message,
          data: { route: 'today' },
          android: { priority: 'normal', ttl: '0s', collapse_key: 'hiyori-review' },
        },
      },
    }
  }
}
async function transport(request) {
  const { platform, origin, path, headers, body } = request
  if (platform === 'android') {
    const response = await fetch(origin + path, {
      method: 'POST',
      headers,
      redirect: 'error',
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    })
    const removed =
      response.status === 404 &&
      (await response.json().catch(() => null))?.error?.details?.some(
        (d) => d.errorCode === 'UNREGISTERED',
      )
    return response.ok ? 'sent' : removed ? 'retired' : 'failed'
  }
  return new Promise((resolve) => {
    const session = connect(origin)
    let settled = false
    const end = (state) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      session.destroy()
      resolve(state)
    }
    const timer = setTimeout(() => end('failed'), 10000)
    session.on('error', () => end('failed'))
    const stream = session.request({ ':method': 'POST', ':path': path, ...headers })
    stream.on('error', () => end('failed'))
    stream.on('response', (h) =>
      end(h[':status'] === 200 ? 'sent' : h[':status'] === 410 ? 'retired' : 'failed'),
    )
    stream.end(JSON.stringify(body))
  })
}
// Private operator action, never a browser endpoint. One named account and one
// fixed, non-sensitive reminder. No intervals, automatic sends or bulk mode.
export async function remind(
  db,
  { account, send = false, env = process.env, now = Date.now(), dispatch = transport },
) {
  if (
    env.HIYORI_PUSH !== '1' ||
    env.HIYORI_CLOUD === '0' ||
    !account ||
    !/^[a-zA-Z0-9_-]{22}$/.test(account)
  )
    throw Error('需要已启用的账号推送和唯一的目标账号。')
  const tally = { eligible: 0, configured: 0, sent: 0, retired: 0, failed: 0, skipped: 0 }
  const list = db.prepare(
    'SELECT d.* FROM devices d JOIN sessions s ON d.session=s.secret WHERE s.owner=? AND s.expires>?',
  )
  const matches = await queryPlan(
    db,
    function* () {
      return yield list.all(account, now)
    },
    { readOnly: true },
  )
  const live = db.prepare(
    'SELECT 1 FROM devices d JOIN sessions s ON d.session=s.secret WHERE d.installation=? AND d.token=? AND d.session=? AND s.owner=? AND s.expires>?',
  )
  const retire = db.prepare('DELETE FROM devices WHERE installation=? AND token=? AND session=?')
  if (send && db.dialect !== 'postgres')
    db.exec(`CREATE TABLE IF NOT EXISTS push_latest(
   installation TEXT PRIMARY KEY REFERENCES devices(installation) ON DELETE CASCADE,
   at INTEGER NOT NULL
 ) STRICT`)
  const claim = send
    ? db.prepare(
        'INSERT INTO push_latest(installation,at) VALUES(?,?) ON CONFLICT(installation) DO UPDATE SET at=excluded.at WHERE push_latest.at<=excluded.at-?',
      )
    : null
  for (const row of matches) {
    const request = providerRequest(row.platform, row.token, env)
    tally.eligible++
    if (!request) continue
    tally.configured++
    if (!send) continue
    // Recheck the binding and claim the daily slot in one transaction.
    const claimed = await queryPlan(db, function* () {
      const active = yield live.get(row.installation, row.token, row.session, account, now)
      if (!active) return false
      const { changes } = yield claim.run(row.installation, now, day)
      return changes > 0
    })
    if (!claimed) {
      tally.skipped++
      continue
    }
    // Leave an attempt on timeout to avoid duplicate delivery after a lost ACK.
    try {
      const result = await dispatch(request)
      if (result === 'retired') {
        await queryPlan(db, function* () {
          yield retire.run(row.installation, row.token, row.session)
        })
        tally.retired++
      } else if (result === 'sent') tally.sent++
      else tally.failed++
    } catch {
      tally.failed++
    }
  }
  return tally
}
