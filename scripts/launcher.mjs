import { existsSync, statSync, readdirSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { join } from 'node:path'
function newer(file, stamp) {
  const s = statSync(file)
  return s.isFile() ? s.mtimeMs > stamp : readdirSync(file).some((p) => newer(join(file, p), stamp))
}
try {
  const index = 'dist/sw.js'
  const rebuild =
    !existsSync(index) ||
    [
      'src',
      'public',
      'content/kanji-focus.json',
      'content/syntax.txt',
      'content/contrast.json',
      'content/contrast-ruby.json',
      'content/sound-laws.txt',
      'content/intro-ruby.json',
      'content/paragraphs.json',
      'content/dictionary-ruby.json',
      'index.html',
      'vite.config.ts',
      'package-lock.json',
      'scripts/worker.js',
      'scripts/parts.mjs',
      'scripts/shell.mjs',
      'scripts/source-maps.mjs',
      'scripts/release-files.mjs',
      'scripts/offline.mjs',
    ].some((f) => newer(f, statSync(index).mtimeMs))
  if (rebuild) {
    if (!existsSync('node_modules/vite/package.json'))
      execSync('npm ci --no-audit --no-fund', { stdio: 'inherit' })
    execSync('npm run build', { stdio: 'inherit' })
  }
  process.argv.push('--open')
  await import('./serve.mjs')
} catch (e) {
  console.error('启动失败', e.message)
  process.exitCode = 1
}
