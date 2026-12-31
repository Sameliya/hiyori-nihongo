import { createServer } from 'node:http'
import { relay } from './relay.mjs'
import { createReadStream, existsSync, statSync, readFileSync } from 'node:fs'
import { pipeline } from 'node:stream'
import { resolve, sep, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { spawn } from 'node:child_process'

const home = fileURLToPath(new URL('../dist/', import.meta.url))
const port = Number(process.env.HIYORI_PORT || 5188)
const local = 'http://127.0.0.1:' + port
const types = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
}
function entryPath() {
  const source = readFileSync(resolve(home, 'sw.js'), 'utf8')
  const id = source.match(/version="(hiyori-[0-9a-f]{16})"/)?.[1]
  if (!id) throw Error('无法确认离线课程版本')
  return '/open.html?v=' + id
}
function openApp() {
  if (!process.argv.includes('--open') || process.env.HIYORI_NO_OPEN === '1') return
  const link = local + entryPath()
  const args =
    process.platform === 'win32'
      ? ['explorer.exe', link]
      : process.platform === 'darwin'
        ? ['open', link]
        : ['xdg-open', link]
  spawn(args[0], args.slice(1), { detached: true, stdio: 'ignore', windowsHide: true }).unref()
}
if (!existsSync(resolve(home, 'index.html'))) throw Error('请先运行 npm run build')
// The portable ZIP is static. Only a source checkout with an explicitly
// configured database imports the optional backend.
let backend
const database = process.argv.includes('--homeops') ? 'homeops' : process.env.HIYORI_DB
if (database) {
  const { apiHandler } = await import('../server/services.mjs')
  const { openRuntime, schedulePurge } = await import('../server/runtime.mjs')
  const { db, services } = await openRuntime(database)
  backend = { services, respond: apiHandler(services, { origin: [local, 'http://localhost:' + port] }) }
  await services.purge()
  const interval = schedulePurge(services)
  const close = () =>
    server.close(async () => {
      clearInterval(interval)
      await db.close()
    })
  process.once('SIGTERM', close)
  process.once('SIGINT', close)
}
const textCache = new Map()
const server = createServer((req, res) => {
  res.setHeader('X-Hiyori', '1')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; worker-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' https: http://127.0.0.1:* http://localhost:*; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  )
  res.setHeader('Cache-Control', 'no-cache')
  try {
    if (!['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host)) {
      res.writeHead(403)
      res.end()
      return
    }
    const pathname = decodeURIComponent(new URL(req.url, local).pathname)
    if (backend && req.url.startsWith('/api/')) {
      void backend.respond(req, res)
      return
    }
    if (backend && /\/catalog(?:-[0-9a-f]+)?\.json$/.test(pathname))
      res.setHeader('X-Hiyori-Services', backend.services.capabilities)
    if (req.url === '/__hiyori/chat') {
      void relay(req, res, port)
      return
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405)
      res.end()
      return
    }
    if (pathname === '/') {
      res.setHeader('X-Hiyori-Entry', entryPath())
      res.setHeader('X-Hiyori-Relay', '1')
    }
    const file = resolve(home, '.' + (pathname === '/' ? '/index.html' : pathname))
    if (!file.startsWith(resolve(home) + sep)) throw Error()
    const meta = statSync(file)
    if (!meta.isFile()) throw Error()
    if (/(?:^\/assets\/|-[a-f0-9]{16}\.)/.test(pathname))
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    const ext = extname(file)
    // Source checkouts have hidden maps. Packaged builds omit them.
    if ((ext === '.js' || ext === '.css') && existsSync(file + '.map')) {
      res.setHeader('SourceMap', encodeURI(pathname + '.map'))
    }
    res.setHeader('Content-Type', types[ext] || 'application/octet-stream')
    const compress =
      ['.js', '.css', '.json', '.html', '.svg'].includes(ext) &&
      /\bgzip\b/.test(req.headers['accept-encoding'] || '')
    if (compress) {
      const stamp = [meta.mtimeMs, meta.size, meta.ino].join('-')
      const previous = textCache.get(file)
      const buffer =
        previous?.stamp === stamp ? previous.buffer : gzipSync(readFileSync(file), { level: 4 })
      if (textCache.size > 48) textCache.clear()
      textCache.set(file, { stamp, buffer })
      res.setHeader('Content-Encoding', 'gzip')
      res.setHeader('Vary', 'Accept-Encoding')
      res.setHeader('Content-Length', buffer.length)
      res.end(req.method === 'HEAD' ? undefined : buffer)
      return
    }
    res.setHeader('Content-Length', meta.size)
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    pipeline(createReadStream(file), res, (err) => {
      if (err && !res.destroyed) res.destroy()
    })
  } catch {
    res.writeHead(404)
    res.end('Not found')
  }
})
server.on('error', async (err) => {
  if (err.code === 'EADDRINUSE' && process.argv.includes('--open')) {
    try {
      const response = await fetch(local, { method: 'HEAD', signal: AbortSignal.timeout(1500) })
      if (response.headers.get('X-Hiyori') === '1') {
        if (response.headers.get('X-Hiyori-Entry') !== entryPath()) {
          console.error('另一个版本的日和日语还在运行。请先在旧窗口按 Ctrl+C，再启动新版。')
          process.exitCode = 1
          return
        }
        openApp()
        return
      }
    } catch {}
  }
  console.error('无法启动日和日语，本地端口可能已被占用。', err.message)
  process.exitCode = 1
})
server.listen(port, '127.0.0.1', () => {
  console.log('日和日语  ' + local + '   Ctrl+C 停止')
  openApp()
})
