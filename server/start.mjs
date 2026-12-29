import { createServer } from 'node:http'
import { apiHandler, openServiceFile, createServices } from './services.mjs'
const mode = process.argv[2] ?? 'serve'
if (!['report', 'purge', 'serve'].includes(mode)) throw Error('参数仅支持 serve、report、purge。')
const db = openServiceFile()
const service = createServices(db)
service.purge()
if (mode === 'report') {
  console.log(JSON.stringify(service.summary(), null, 2))
  db.close()
} else if (mode === 'purge') {
  db.close()
} else {
  const port = Number(process.env.HIYORI_SERVICE_PORT || 5191)
  const origin = process.env.HIYORI_ORIGIN
  if (!origin || new URL(origin).origin !== origin || !origin.startsWith('https://'))
    throw Error('请用 HIYORI_ORIGIN 指定反向代理前端的 HTTPS 源站，不含路径。')
  const serve = apiHandler(service, { origin, proxy: true, native: process.env.HIYORI_NATIVE === '1' })
  const server = createServer({ requestTimeout: 60_000, headersTimeout: 10_000 }, serve)
  const interval = setInterval(() => service.purge(), 3600000)
  interval.unref()
  const close = () =>
    server.close(() => {
      clearInterval(interval)
      db.close()
    })
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
  server.listen(port, '127.0.0.1', () =>
    console.log('服务已监听回环端口 %d，已启用 %s', port, service.capabilities),
  )
}
