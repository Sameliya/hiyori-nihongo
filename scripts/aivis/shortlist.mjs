// Optional, private handoff for a listener. No player, audio device, account
// data or network. Each cut is copied byte-for-byte, including shared cues.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { zipSync, strToU8 } from 'fflate'
import { buildCatalog } from '../native-review-catalog.mjs'
import { sha256 } from '../native-review-evidence.mjs'
import { emptyLedger, reviewState, sheetRow, toCSV } from '../native-review-log.mjs'

const { positionals } = parseArgs({ allowPositionals: true })
if (positionals.length !== 1) throw Error('请提供 audio:audit 生成的核验报告路径')
const report = JSON.parse(readFileSync(positionals[0], 'utf8'))
const ledgerFile = '.scratch/native-review/ledger.json'
const ledger = existsSync(ledgerFile) ? JSON.parse(readFileSync(ledgerFile, 'utf8')) : emptyLedger()
const { rows } = buildCatalog()
const grouped = Map.groupBy(
  rows.filter((r) => r.mode === 'audio'),
  (r) => sha256(r.key),
)
const current = reviewState(rows, ledger)
const queue = report.reviewCandidates.toSorted(
  (a, b) =>
    Number(!!b.checkNumberOrNegative) - Number(!!a.checkNumberOrNegative) ||
    Number(b.distance ?? 0) - Number(a.distance ?? 0),
)
const items = [],
  sheet = [],
  entries = {}
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const section = {
  conversation: '课内对话',
  reading: '课文',
  word: '词头',
  example: '课内例句',
  slow: '慢读',
  shadow: '跟读',
  exam: 'N1 听力',
  trial: '短卷',
  duty: '值班',
  weekly: '周测',
  edition: '编辑部',
  letter: '来信',
  kana: '假名例句',
  examples: '词典例句',
  gloss: '补充词表',
  teaching: '教学词头',
  typecase: '汉字练习',
  press: '小报',
  examN2: 'N2 听力',
  examN3: 'N3 听力',
  examN4: 'N4 听力',
  examN5: 'N5 听力',
}
const ready = new Set()
for (const flag of queue) {
  const group = grouped.get(flag.key)?.filter((r) => r.sha256 === flag.sha)
  assert(group?.length, '报告和录音不一致，请重新核验')
  assert(!ready.has(flag.key), '重复标记')
  ready.add(flag.key)
  const first = group[0]
  const n = String(items.length + 1).padStart(3, '0')
  const path = 'mp3/' + n + '-' + flag.sha.slice(0, 10) + '.mp3'
  const bytes = readFileSync(first.pack).subarray(first.offset, first.offset + first.bytes)
  assert.equal(sha256(bytes), flag.sha)
  entries[path] = [bytes, { level: 0 }]
  const place = first.question || (first.day && first.group !== 'exam' ? '第 ' + first.day + ' 站' : '')
  const reason =
    flag.reason === 'duration' ? '语速' : flag.checkNumberOrNegative ? '数量、时间或否定' : '词句与发音'
  const lines = group
    .map((row) => {
      sheet.push(sheetRow(row, current.get(row.id)))
      const reading =
        row.spoken !== row.text
          ? '<div class="reading">校读稿<span lang="ja">' + esc(row.spoken) + '</span></div>'
          : ''
      return (
        '<div class="line"><small>' +
        esc(row.voice) +
        '　' +
        esc(row.take) +
        '　' +
        (row.startMs / 1000).toFixed(2) +
        '–' +
        (row.endMs / 1000).toFixed(2) +
        ' 秒</small><p lang="ja">' +
        esc(row.text) +
        '</p>' +
        reading +
        '<code>' +
        esc(row.id) +
        '</code></div>'
      )
    })
    .join('')
  items.push(
    '<section><div class="meta"><b>' +
      n +
      '</b> ' +
      esc(section[first.group] ?? first.component) +
      '　' +
      esc(place) +
      '</div><h2>' +
      reason +
      '</h2>' +
      lines +
      '<a href="' +
      path +
      '">打开录音 ' +
      n +
      '</a></section>',
  )
}
assert(items.length > 0, '当前没有待复核的录音')
const page =
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>沿途来信　语音复核</title><style>body{margin:0 auto;padding:24px 18px 56px;max-width:42rem;color:#263931;background:#faf8f1;font:16px/1.65 system-ui;overflow-wrap:anywhere}h1{font:600 30px/1.4 serif}h2{margin:4px 0 10px;font-size:17px}section{padding:24px 0 20px;border-top:1px solid #d4d7ce}b{margin-right:10px;color:#98402f}.meta,small,code,.reading{font-size:14px;color:#475d58}.line{margin:12px 0}p[lang=ja]{font-size:20px;line-height:1.7;margin:4px 0}.reading span{display:block}a{display:inline-block;border-radius:6px;padding:10px 14px;background:#205446;color:white;text-decoration:none}code{font-size:12px}header{padding-bottom:14px}</style><body><header><div class="meta">沿途来信</div><h1>语音复核</h1><p>共 ' +
  items.length +
  ' 条录音。自动转写与原稿有差异，可能是数字写法、语气词或识别偏差。请对照日文听录音，用同一编号在 review.csv 查找。自动检查没有代替审校者签字。</p><p>请先完整解压。只有点选录音链接才会打开对应的 MP3。</p></header>' +
  items.join('') +
  '</body></html>'
entries['index.html'] = strToU8(page)
entries['review.csv'] = strToU8(toCSV(sheet))
entries['README.txt'] = strToU8(
  '请先完整解压，再打开 index.html。每个 MP3 的文件名及页面编号按 review.csv 的顺序排列。同一条录音的多个语段共用文件，可按页面中的行号查阅。填表方式见说明。请勿修改录音或表中的编号。',
)
entries['review-guide.md'] = readFileSync('docs/native-review.md')
const out = zipSync(entries, { level: 6 })
mkdirSync('output', { recursive: true, mode: 0o700 })
const target = 'output/aivis-review-' + sha256(out).slice(0, 10) + '.zip'
if (!existsSync(target)) writeFileSync(target, out, { flag: 'wx', mode: 0o600 })
console.log(JSON.stringify({ target, clips: items.length, rows: sheet.length, bytes: out.length }))
