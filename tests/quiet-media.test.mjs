// Verify safe defaults without launching any browser or exposing a real media API.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'

test('未配置环境或配置值写错时，手机测试依然保持无声', () => {
  for (const value of [undefined, '1', 'false', '']) {
    const env = { ...process.env }
    if (value === undefined) delete env.HIYORI_QUIET
    else env.HIYORI_QUIET = value
    const code = `
      import assert from 'node:assert/strict'
      import { quiet, quietMedia } from './scripts/quiet-media.mjs'
      assert.equal(quiet, true)
      let installed = 0
      await quietMedia({addInitScript: fn => {assert.equal(typeof fn, 'function'); installed++}})
      assert.equal(installed, 1)`
    execFileSync(process.execPath, ['--input-type=module', '-e', code], { env })
  }
})
test('独立浏览器检查都在导航之前安装无声适配，连续听力专测默认拒绝启动', () => {
  const targets = readdirSync('scripts').filter((name) => /\.(?:mjs|ts)$/.test(name))
  for (const name of targets) {
    const source = readFileSync('scripts/' + name, 'utf8')
    if (!/\.launch(?:Server|PersistentContext)?\(/.test(source)) continue
    if (name === 'continuous-listening.mjs') {
      const guard = source.indexOf('if (quiet)')
      assert(guard >= 0 && guard < source.indexOf('chromium.launch('))
      assert.match(source, /if \(quiet\)\s+throw Error/)
    } else {
      assert.match(source, /await quietMedia\(/, name)
    }
  }
})
