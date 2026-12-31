import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'

export function homeopsPython(file, args = []) {
  // Use the interpreter containing the configured helper and psycopg. No
  // connection secret, SQL argument or course content goes into argv or env.
  const home = homedir()
  const python = join(home, '.local/share/homeops-db/venv/bin/python')
  return spawn(python, ['-I', '-B', fileURLToPath(new URL(file, import.meta.url)), ...args], {
    env: { HOME: home, PATH: process.env.PATH || '/usr/bin:/bin', LANG: 'en_US.UTF-8' },
    stdio: ['pipe', 'pipe', 'ignore'],
  })
}
const unavailable = () => Error('无法访问学习数据库，请检查本机 HomeOps 连接。')
function connect() {
  const process = homeopsPython('./avalon.py')
  const lines = createInterface({ input: process.stdout, crlfDelay: Infinity })
  let pending,
    closed = false
  const close = () => {
    if (closed) return
    closed = true
    lines.close()
    process.stdin.destroy()
    if (process.exitCode === null) process.kill()
    pending?.reject(unavailable())
  }
  process.once('error', close)
  process.once('exit', close)
  process.stdin.on('error', close)
  lines.on('line', (line) => {
    if (!pending) return close()
    try {
      const response = JSON.parse(line, (_, v) => {
        if (typeof v === 'number' && !Number.isSafeInteger(v)) throw unavailable()
        return v
      })
      if (!response.ok) pending.reject(unavailable())
      else pending.resolve(response.value)
    } catch {
      close()
    }
  })
  return {
    close,
    get closed() {
      return closed
    },
    send(request) {
      if (closed || pending) return Promise.reject(unavailable())
      return new Promise((resolve, reject) => {
        const timer = setTimeout(close, 25000)
        function finish(fn, value) {
          clearTimeout(timer)
          pending = undefined
          fn(value)
        }
        pending = { resolve: (value) => finish(resolve, value), reject: (e) => finish(reject, e) }
        try {
          process.stdin.write(JSON.stringify(request) + '\n')
        } catch {
          close()
        }
      })
    },
  }
}

export function createPostgres({ open = connect } = {}) {
  let connection,
    queued = Promise.resolve(),
    closing = false,
    waiting = 0
  async function perform(steps, readOnly) {
    if (!connection || connection.closed) connection = open()
    const client = connection
    try {
      await client.send({ op: 'begin', readOnly })
      const plan = steps()
      let step = plan.next()
      while (!step.done) {
        const value = await client.send(step.value)
        step = plan.next(value ?? undefined)
      }
      await client.send({ op: 'commit' })
      return step.value
    } catch (e) {
      // A lost COMMIT acknowledgement must never cause an automatic replay.
      await client.send({ op: 'rollback' }).catch(() => client.close())
      throw e
    }
  }
  return {
    dialect: 'postgres',
    prepare(sql) {
      const command =
        (op) =>
        (...params) => ({ op, sql, params })
      return { get: command('get'), run: command('run'), all: command('all') }
    },
    transaction(steps, readOnly = false) {
      if (closing || waiting >= 64) return Promise.reject(unavailable())
      waiting++
      const result = queued
        .then(() => perform(steps, readOnly))
        .finally(() => {
          waiting--
        })
      queued = result.catch(() => {})
      return result
    },
    async close() {
      closing = true
      await queued
      connection?.close()
    },
  }
}
