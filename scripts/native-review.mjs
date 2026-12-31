// Run with tsx. All reports and human decisions stay outside the client.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { buildCatalog } from './native-review-catalog.mjs'
import { digest, makeEvidence } from './native-review-evidence.mjs'
import {
  applyDecisions,
  emptyLedger,
  fromCSV,
  reviewState,
  sheetRow,
  summarize,
  toCSV,
} from './native-review-log.mjs'

const project = dirname(dirname(fileURLToPath(import.meta.url)))
const workspace = join(project, '.scratch', 'native-review')
const encode = (value) => JSON.stringify(value, null, 2) + '\n'
const fail = (message) => {
  throw Error(message)
}
const inside = (home, file) => {
  const local = relative(home, file)
  return local === '' || (!isAbsolute(local) && local !== '..' && !local.startsWith('..' + sep))
}
function destination(input) {
  const requested = resolve(input ?? workspace)
  let base = requested
  while (!existsSync(base)) base = dirname(base)
  const dir = resolve(realpathSync(base), relative(base, requested))
  if (inside(project, dir) && !inside(join(project, '.scratch'), dir))
    fail('项目内输出仅允许使用 .scratch 子目录')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  return dir
}
function writeAtomic(dir, name, value) {
  const tmp = join(dir, '.' + name + '.' + process.pid + '.tmp')
  writeFileSync(tmp, encode(value), { flag: 'wx', mode: 0o600 })
  try {
    renameSync(tmp, join(dir, name))
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp)
  }
}
function template(dir, base, extension, contents) {
  // Preserve a worksheet that somebody has already started editing.
  for (let i = 1; ; i++) {
    const name = base + (i === 1 ? '' : '-' + i) + extension
    const file = join(dir, name)
    if (existsSync(file)) {
      if (readFileSync(file, 'utf8') === contents) return name
      continue
    }
    writeFileSync(file, contents, { flag: 'wx', mode: 0o600 })
    return name
  }
}
function load(file) {
  const extension = extname(file).toLowerCase()
  if (!['.csv', '.json'].includes(extension)) fail('输入应为 UTF-8 的 CSV 或 JSON')
  const source = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  if (extension === '.csv') return fromCSV(source)
  let parsed
  try {
    parsed = JSON.parse(source)
  } catch {
    fail('JSON 格式不完整')
  }
  if (!Array.isArray(parsed)) fail('JSON 顶层应为审听表数组')
  return parsed
}

export function run(args, author = buildCatalog) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      dir: { type: 'string' },
      input: { type: 'string' },
      'require-complete': { type: 'boolean' },
      help: { type: 'boolean' },
    },
  })
  if (values.help) {
    console.log(
      'tsx scripts/native-review.mjs [export|import|report] [--input <CSV/JSON>] [--dir <目录>] [--require-complete]',
    )
    return
  }
  const [command = 'export', input] = positionals
  if (
    !['export', 'import', 'report'].includes(command) ||
    positionals.length > 2 ||
    (input && values.input) ||
    (command === 'import') !== Boolean(input || values.input)
  )
    fail('命令或参数不匹配，请查看 --help')
  if (process.cwd() !== project) fail('请从仓库根目录运行')
  const dir = destination(values.dir)
  const lock = join(dir, '.writing')
  try {
    writeFileSync(lock, '', { flag: 'wx', mode: 0o600 })
  } catch {
    fail('目录不可写或已有审听操作进行中')
  }
  try {
    const { manifest, rows, volumes = [{ manifest, name: 'baseline' }] } = author()
    const evidenceOf = (decisions) =>
      Object.fromEntries(
        volumes.map((volume) => [
          volume.name,
          makeEvidence(volume.manifest, rows, decisions, volume.pack),
        ]),
      )
    const file = join(dir, 'ledger.json')
    const prior = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : emptyLedger()
    const ledger = command === 'import' ? applyDecisions(rows, prior, load(input ?? values.input)) : prior
    const state = reviewState(rows, ledger)
    const summary = summarize(rows, state, ledger)
    const allEvidence = evidenceOf(state)
    const evidence = allEvidence[volumes[0].name]
    summary.volumes = Object.fromEntries(
      volumes.map((v) => [
        v.name,
        { keys: Object.keys(v.manifest.clips).length, approved: allEvidence[v.name].recordings.length },
      ]),
    )
    summary.approvedRecordings = Object.values(allEvidence).reduce(
      (sum, e) => sum + e.recordings.length,
      0,
    )
    summary.catalogVersion = digest(rows.map((r) => [r.id, r.version]))
    if (command === 'import' || !existsSync(file)) {
      const blank = evidenceOf(new Map())
      writeAtomic(dir, 'evidence.json', blank[volumes[0].name])
      writeAtomic(dir, 'evidence-all.json', blank)
      writeAtomic(dir, 'ledger.json', ledger)
    }
    if (command === 'export') {
      const sheet = rows.map((r) => sheetRow(r, state.get(r.id)))
      const tag = 'review-' + digest([ledger.head, summary.catalogVersion]).slice(0, 16)
      const json = template(dir, tag, '.json', encode(sheet))
      const csv = template(dir, tag, '.csv', toCSV(sheet))
      writeAtomic(dir, 'catalog.json', { version: 1, catalogVersion: summary.catalogVersion, rows })
      writeAtomic(dir, 'latest.json', {
        json,
        csv,
        catalogVersion: summary.catalogVersion,
        head: ledger.head,
      })
      summary.worksheets = [json, csv]
    }
    writeAtomic(dir, 'report.json', summary)
    writeAtomic(dir, 'evidence.json', evidence)
    writeAtomic(dir, 'evidence-all.json', allEvidence)
    return summary
  } finally {
    unlinkSync(lock)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = run(process.argv.slice(2))
    if (result) {
      const { positions, audio, events, counts, approvedRecordings, completed, worksheets } = result
      console.log(
        JSON.stringify({ positions, audio, events, counts, approvedRecordings, completed, worksheets }),
      )
      if (process.argv.includes('--require-complete') && !completed) process.exitCode = 2
    }
  } catch (error) {
    // Avoid leaking a filename, local user account or malformed input value.
    console.error(
      error.code ||
        error instanceof SyntaxError ||
        /\/(?:Users|home|var|private|tmp)\//u.test(error.message)
        ? '审听目录读写或校验失败，请核对输入和文件版本'
        : error.message,
    )
    process.exitCode = 1
  }
}
