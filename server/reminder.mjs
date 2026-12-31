import { openDatabase } from './runtime.mjs'
import { remind } from './push.mjs'

const options = process.argv.slice(2)
if (options.length > 1 || (options.length === 1 && options[0] !== '--send'))
  throw Error('仅支持无参数检查或 --send 单账号发送。')
const db = await openDatabase()
try {
  const result = await remind(db, {
    account: process.env.HIYORI_ACCOUNT,
    send: options.includes('--send'),
  })
  console.log(JSON.stringify(result))
  if (result.failed || !result.configured) process.exitCode = 1
} finally {
  await db.close()
}
