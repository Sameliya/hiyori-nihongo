import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { createServices, apiHandler } from '../server/services.mjs'

// Each browser scenario owns a real same-origin HTTP adapter and an isolated
// in-memory database. Interception by page.route cannot see all SW requests.
export async function liveService(baseURL, inspect = () => {}, options = {}) {
  const upstream = new URL(baseURL)
  if (upstream.hostname !== '127.0.0.1' || upstream.protocol !== 'http:')
    throw Error('Only a local mobile server is permitted.')
  const db = new DatabaseSync(':memory:')
  const service = createServices(db, { env: {}, ...options })
  let respond
  const server = createServer((req, res) => {
    if (req.url.startsWith('/api/')) {
      void respond(req, res)
      return
    }
    // The service worker may fetch packs outside page.route. Simulate a
    // missing range at the HTTP boundary and leave every other file intact.
    if (req.url.startsWith('/voice/a-') && options.missingVoice?.(req.url)) {
      res.writeHead(503, { 'Cache-Control': 'no-store' })
      res.end()
      return
    }
    const proxy = request(
      {
        hostname: '127.0.0.1',
        port: upstream.port,
        path: req.url,
        method: req.method,
        headers: { ...req.headers, host: upstream.host },
      },
      (r) => {
        const headers = { ...r.headers }
        if (/\/catalog(?:-[0-9a-f]+)?\.json$/.test(req.url))
          headers['x-hiyori-services'] = service.capabilities
        res.writeHead(r.statusCode, headers)
        r.pipe(res)
      },
    )
    proxy.on('error', () => {
      if (!res.headersSent) res.writeHead(502)
      res.end()
    })
    req.pipe(proxy)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  respond = apiHandler(
    {
      async handle(req) {
        const result = await service.handle(req)
        await inspect(req, result.status)
        return result
      },
    },
    { origin: url },
  )
  return {
    url,
    db,
    service,
    async close() {
      const closed = once(server, 'close')
      server.close()
      server.closeAllConnections()
      await closed
      db.close()
    },
  }
}
