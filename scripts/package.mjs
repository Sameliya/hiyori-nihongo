import { releaseFiles } from './release-files.mjs'
/** Bundle the verified static release and local server only. No user storage, test credentials or authoring tools. */
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { strToU8, zipSync, unzipSync } from 'fflate'
import path from 'node:path'
const windows = process.argv.includes('--windows')
const output = 'release'
mkdirSync(output, { recursive: true })
const files = {}
const root = 'Hiyori/'
function add(name, source = name) {
  const data = readFileSync(source)
  const binary = /\.(webp|png|pack|mp3|woff2)$/.test(name)
  files[root + name] = [new Uint8Array(data), { level: binary ? 0 : 7 }]
}
const published = releaseFiles('dist')
if (!published.length) throw Error('Build the application first')
for (const name of published) add('dist/' + name)
add('scripts/serve.mjs')
add('scripts/relay.mjs')
add('sources.txt', 'public/credits.txt')
if (windows) {
  const folder = '.scratch/runtime-win-x64/'
  for (const [file, hash] of Object.entries({
    'node.exe': '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e',
    LICENSE: '64baf6633cdbe45fcb8c0cabcb9c278b325b1ff1f828b51481d4e4e2b4c8c7c6',
  })) {
    const body = readFileSync(folder + file)
    if (createHash('sha256').update(body).digest('hex') !== hash) throw Error('Runtime mismatch: ' + file)
    files[root + 'runtime/' + file] = [new Uint8Array(body), { level: 4 }]
  }
  add('runtime/origin.json', 'docs/evidence/runtime.json')
}
const launcher = windows
  ? '@echo off\r\ncd /d "%~dp0"\r\n"%~dp0runtime\\node.exe" "%~dp0scripts\\serve.mjs" --open\r\nif errorlevel 1 pause\r\n'
  : '@echo off\r\ncd /d "%~dp0"\r\nwhere node >nul 2>nul\r\nif errorlevel 1 (\r\n echo Please install Node.js 22.13+ or 24 LTS. https://nodejs.org/\r\n pause\r\n exit /b 1\r\n)\r\nnode scripts\\serve.mjs --open\r\nif errorlevel 1 pause\r\n'
files[root + 'Start.cmd'] = strToU8(launcher)
const readme = readFileSync('README.md', 'utf8')
  .split('## 从源码运行')[0]
  .replace(/<!-- development -->[\s\S]*?<!-- end development -->\s*/, '')
  .replace(
    'Windows 用户在项目根目录双击 **启动日和日语.cmd**。已有生产包时直接启动。若尚未构建，启动器会先安装依赖并构建。',
    '请完整解压。Windows 双击 **Start.cmd**，其他系统在解压的 Hiyori 文件夹中执行 node scripts/serve.mjs --open。',
  )
  .replace('需要下载依赖时须联网。', '此包已构建完毕，无需 npm install。')
const intro = windows
  ? readme.replace(
      /其他系统在解压的 Hiyori[\s\S]+?无需 npm install。/,
      '包内已含经核对的 Windows x64 Node.js 24.24.0 运行时及许可，不必另行安装。',
    )
  : readme
files[root + '使用说明.md'] = strToU8(intro + '\n\n语音、字形和补充词典署名请看 sources.txt。')
const archive = zipSync(files)
const name = windows ? 'Hiyori-Windows-x64.zip' : 'Hiyori.zip'
const destination = path.join(output, name)
const pending = destination + '.pending-' + process.pid
writeFileSync(pending, archive, { flag: 'wx' })
const extracted = unzipSync(readFileSync(pending))
let n = 0
for (const [key, original] of Object.entries(files)) {
  const buf = Array.isArray(original) ? original[0] : original
  if (!Buffer.from(buf).equals(Buffer.from(extracted[key]))) throw Error('Verification error: ' + key)
  n++
}
const sum = createHash('sha256').update(archive).digest('hex')
renameSync(pending, destination)
writeFileSync(destination + '.sha256', sum + '  ' + name + '\n')
console.log('Archive verified:', n, 'files,', archive.length, 'bytes · SHA256', sum)
