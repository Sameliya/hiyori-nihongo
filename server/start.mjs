import { createServer } from 'node:http'
import { apiHandler } from './services.mjs'
import { openRuntime, schedulePurge } from './runtime.mjs'
const mode = process.argv[2] ?? 'serve'
if (!['report', 'purge', 'serve'].includes(mode)) throw Error('参数仅支持 serve、report、purge。')
const { db, services: service } = await openRuntime(process.env.HIYORI_DB, { speech: mode === 'serve' })
await service.purge()
if (mode === 'report') {
  console.log(JSON.stringify(await service.summary(), null, 2))
  await db.close()
} else if (mode === 'purge') {
  await db.close()
} else {
  const port = Number(process.env.HIYORI_SERVICE_PORT || 5191)
  const origin = process.env.HIYORI_ORIGIN
  if (!origin || new URL(origin).origin !== origin || !origin.startsWith('https://'))
    throw Error('请用 HIYORI_ORIGIN 指定反向代理前端的 HTTPS 源站，不含路径。')
  const serve = apiHandler(service, { origin, proxy: true, native: process.env.HIYORI_NATIVE === '1' })
  const server = createServer({ requestTimeout: 60_000, headersTimeout: 10_000 }, serve)
  const interval = schedulePurge(service)
  const close = () =>
    server.close(async () => {
      clearInterval(interval)
      await db.close()
    })
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
  server.listen(port, '127.0.0.1', () =>
    console.log('服务已监听回环端口 %d，已启用 %s', port, service.capabilities),
  )
}
