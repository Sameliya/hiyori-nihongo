import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { prepare, typecheck } from './build.mjs'
import { root } from './config.mjs'

typecheck()
const tests = readdirSync(join(root, 'tests')).filter((file) => file.endsWith('.test.mjs'))
execFileSync(process.execPath, ['--test', ...tests.map((file) => join(root, 'tests', file))], {
  cwd: root,
  stdio: 'inherit',
})
if (process.argv.includes('--stage')) console.log('已核对当前移动离线包', prepare({ check: true }))
