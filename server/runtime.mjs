import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { openServiceFile, createServices } from './services.mjs'
import { createPostgres } from './homeops.mjs'
import { queryPlan } from './sql.mjs'

export async function openDatabase(target = process.env.HIYORI_DB) {
  if (target !== 'homeops') return openServiceFile(target)
  const db = createPostgres()
  try {
    const applied = await queryPlan(
      db,
      function* () {
        return yield db.prepare('SELECT name,checksum FROM hiyori_migrations ORDER BY name').all()
      },
      { readOnly: true },
    )
    const dir = new URL('./migrations/', import.meta.url)
    const expected = readdirSync(dir)
      .filter((s) => s.endsWith('.sql'))
      .sort()
      .map((file) => ({
        name: file.slice(0, -4),
        checksum: createHash('sha256')
          .update(readFileSync(new URL(file, dir)))
          .digest('hex'),
      }))
    if (
      !expected.length ||
      applied.length !== expected.length ||
      expected.some((v, i) => applied[i].name !== v.name || applied[i].checksum !== v.checksum)
    )
      throw Error()
    return db
  } catch {
    await db.close()
    throw Error('无法确认学习数据库版本，请运行 npm run homeops:check。')
  }
}
export async function openRuntime(
  target = process.env.HIYORI_DB,
  { speech = true, env = process.env } = {},
) {
  const db = await openDatabase(target)
  try {
    const enabled = db.dialect === 'postgres' && speech && env.HIYORI_SPEECH !== '0'
    const audio = enabled ? (await import('./speech.mjs')).createSpeechService() : undefined
    const services = createServices(db, { env, speech: audio })
    return { db, services }
  } catch (e) {
    await db.close()
    throw e
  }
}
export function schedulePurge(services) {
  const interval = setInterval(() => {
    void Promise.resolve()
      .then(() => services.purge())
      .catch(() => console.error('过期记录清理失败。'))
  }, 3600000)
  interval.unref()
  return interval
}
