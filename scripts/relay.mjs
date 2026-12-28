// This module is used only by the loopback launcher. It never writes to disk.
// No arbitrary HTTP forwarding: accept one small JSON chat request from our
// own origin, pin its validated destination, and stream back text or JSON.
import { BlockList, isIP } from 'node:net'
import { lookup } from 'node:dns/promises'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { once } from 'node:events'
const reserved = new BlockList()
for (const [ip, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
])
  reserved.addSubnet(ip, bits)
for (const [ip, bits] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
])
  reserved.addSubnet(ip, bits, 'ipv6')
export function isPublic(ip) {
  const family = isIP(ip)
  return family === 4
    ? !reserved.check(ip)
    : family === 6 && /^[23][a-f0-9]{3}:/i.test(ip) && !reserved.check(ip, 'ipv6')
}
const deny = () => {
  throw new Error('Refused')
}
export async function resolveTarget(raw, ownPort, resolve = lookup) {
  if (typeof raw !== 'string' || raw.length > 640 || /[\s\\#?]/.test(raw)) deny()
  const url = new URL(raw)
  if (url.username || url.password || !/^\/(?:[\w.-]+\/)*chat\/completions$/.test(url.pathname)) deny()
  const local = ['127.0.0.1', 'localhost'].includes(url.hostname)
  if (local) {
    if (
      url.protocol !== 'http:' ||
      !url.port ||
      +url.port < 1024 ||
      +url.port === +ownPort ||
      url.pathname !== '/v1/chat/completions'
    )
      deny()
    return { url, address: '127.0.0.1', family: 4 }
  }
  if (url.protocol !== 'https:' || url.hostname.endsWith('.local') || url.hostname.endsWith('.localhost'))
    deny()
  const name = url.hostname.replace(/^\[|\]$/g, '')
  const family = isIP(name)
  const records = family
    ? [{ family, address: name }]
    : await resolve(name, { all: true, verbatim: false })
  if (!records.length || !records.every((entry) => isPublic(entry.address))) deny()
  return { url, ...records[0] }
}
const allowed = ['system', 'user', 'assistant']
export function chatBody(body) {
  if (
    !body ||
    typeof body.model !== 'string' ||
    !body.model.trim() ||
    body.model.length > 120 ||
    !Array.isArray(body.messages) ||
    !body.messages.length ||
    body.messages.length > 80 ||
    !body.messages.every((t) => t && allowed.includes(t.role) && typeof t.content === 'string') ||
    typeof body.stream !== 'boolean'
  )
    deny()
  const payload = {
    model: body.model,
    messages: body.messages.map(({ role, content }) => ({ role, content })),
    stream: body.stream,
  }
  if (body.temperature !== undefined) {
    if (
      typeof body.temperature !== 'number' ||
      !Number.isFinite(body.temperature) ||
      body.temperature < 0 ||
      body.temperature > 2
    )
      deny()
    payload.temperature = body.temperature
  }
  return JSON.stringify(payload)
}
function fail(res, code) {
  if (res.destroyed) return
  if (res.headersSent) {
    res.destroy()
    return
  }
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end('{"error":"request could not be completed"}')
}
function contact(target, key, body, signal) {
  const { url, address, family } = target
  const request = url.protocol === 'http:' ? httpRequest : httpsRequest
  return new Promise((accept, reject) => {
    const call = request(
      {
        hostname: address,
        port: url.port || 443,
        family,
        agent: false,
        method: 'POST',
        signal,
        path: url.pathname,
        servername: isIP(url.hostname) ? undefined : url.hostname,
        headers: {
          Host: url.host,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'Accept-Encoding': 'identity',
          'Content-Length': Buffer.byteLength(body),
          ...(key ? { Authorization: key } : {}),
        },
      },
      accept,
    )
    call.on('error', reject)
    call.end(body)
  })
}
const maxBytes = 384 * 1024
let active = 0
export async function relay(req, res, port) {
  const h = req.headers
  if (
    req.method !== 'POST' ||
    h.origin !== 'http://' + h.host ||
    h['x-hiyori-relay'] !== '1' ||
    (h['sec-fetch-site'] && h['sec-fetch-site'] !== 'same-origin') ||
    !/^application\/json(?:;|$)/i.test(h['content-type'] || '')
  )
    return fail(res, 403)
  if (active >= 4) return fail(res, 429)
  if (+h['content-length'] > maxBytes) return fail(res, 413)
  const key = h.authorization || ''
  if (key && !/^Bearer [\x21-\x7e]{1,8000}$/.test(key)) return fail(res, 400)
  const cancel = new AbortController()
  const timer = setTimeout(() => cancel.abort(), 45000)
  res.once('close', () => cancel.abort())
  active++
  try {
    let body, target
    try {
      let length = 0
      const chunks = []
      for await (const chunk of req) {
        length += chunk.length
        if (length > maxBytes) return fail(res, 413)
        chunks.push(chunk)
      }
      body = chatBody(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      target = await resolveTarget(h['x-hiyori-endpoint'], port)
    } catch (e) {
      return fail(res, ['ENOTFOUND', 'EAI_AGAIN'].includes(e?.code) ? 502 : 400)
    }
    const upstream = await contact(target, key, body, cancel.signal)
    const type = upstream.headers['content-type'] || ''
    const status = upstream.statusCode
    if (status !== 200 || !/^(\s*application\/json|text\/event-stream)(?:;|\s*$)/i.test(type)) {
      upstream.destroy()
      return fail(res, status >= 400 && status < 600 ? status : 502)
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.flushHeaders()
    let size = 0
    for await (const chunk of upstream) {
      if ((size += chunk.length) > 2000000) throw Error('limit')
      if (!res.write(chunk)) await once(res, 'drain', { signal: cancel.signal })
    }
    res.end()
  } catch {
    fail(res, cancel.signal.aborted ? 504 : 502)
  } finally {
    active--
    clearTimeout(timer)
    cancel.abort()
  }
}
