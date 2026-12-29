// Append-only local decisions. New catalogues carry forward decisions only
// where the complete review target and the expected previous event agree.
import { z } from 'zod'
import { digest, person, validHash, validTime } from './native-review-evidence.mjs'

export const issues = [
  'reading',
  'pitch',
  'mora',
  'timing',
  'role',
  'omission',
  'noise',
  'meaning',
  'option',
  'text',
  'other',
]
const mutable = ['action', 'reviewer', 'at', 'checked', 'issue', 'note']
const keys = ['id', 'version', 'head']
const simple = [
  'scope',
  'volume',
  'group',
  'lexicon',
  'level',
  'day',
  'paper',
  'question',
  'type',
  'component',
  'option',
  'position',
  'subject',
  'term',
  'text',
  'reading',
  'meaning',
  'example',
  'mora',
  'accent',
  'pitch',
  'accentSource',
  'homophones',
  'frequency',
  'priority',
  'role',
  'voice',
  'spoken',
  'take',
  'part',
  'source',
  'wordSource',
  'key',
  'pack',
  'offset',
  'bytes',
  'sha256',
  'startMs',
  'endMs',
  'pauseMs',
  'scriptSha256',
  'mode',
]
const fields = [
  ...keys,
  'status',
  'lastAction',
  'lastReviewer',
  'lastIssue',
  'lastNote',
  ...mutable,
  ...simple,
  'risks',
  'tracks',
  'locations',
]
const maxText = 1000
const cleanText = z
  .string()
  .max(maxText)
  .refine((s) => s === s.trim() && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(s))
const fingerprint = z.string().refine(validHash)
const inputs = z
  .object({
    id: z.string().min(1).max(500),
    version: fingerprint,
    head: z.union([z.literal(''), fingerprint]),
    action: z.enum(['review', 'verify', 'issue', 'revision']),
    reviewer: cleanText.refine((s) => person(s).length > 0 && s.length <= 70 && !/[\n\r]/u.test(s)),
    at: z.string().refine(validTime),
    checked: z.enum(['heard', 'read', '']),
    issue: z.enum(['', ...issues]),
    note: cleanText,
  })
  .strict()
const ledgerEvent = inputs
  .extend({
    mode: z.enum(['audio', 'text']),
    target: z
      .object({
        source: z.string(),
        text: z.string(),
        key: z.string(),
        part: z.number().int().min(0),
        sha256: z.string(),
      })
      .strict(),
    previous: z.union([z.literal(''), fingerprint]),
    hash: fingerprint,
  })
  .strict()

export const emptyLedger = () => ({ version: 1, head: '', events: [] })
function requireValue(value, message) {
  if (!value) throw Error(message)
}
function decision(old, entry) {
  requireValue(entry.head === (old?.head ?? ''), '已被更新，不能重复提交旧表')
  requireValue(!old || Date.parse(entry.at) >= Date.parse(old.at), '时间早于该条上次操作')
  const current = old?.version === entry.version
  const prior = current ? old.status : old ? 'stale' : 'pending'
  const record = {
    id: entry.id,
    version: entry.version,
    head: entry.hash,
    at: entry.at,
    lastAction: entry.action,
    lastReviewer: entry.reviewer,
    lastIssue: entry.issue,
    lastNote: entry.note,
  }
  if (entry.action === 'issue') {
    requireValue(entry.issue && entry.note, '问题需要分类和具体说明')
    requireValue(
      !entry.checked || entry.checked === (entry.mode === 'audio' ? 'heard' : 'read'),
      '核验方式与素材不符',
    )
    return { ...record, status: 'issue' }
  }
  requireValue(!entry.issue, '只有问题记录可以填写问题分类')
  if (entry.action === 'revision') {
    requireValue(old?.status === 'issue' || prior === 'stale', '修订前须有问题或版本变化')
    requireValue(entry.note && !entry.checked, '修订须说明变更内容，不能同时签收')
    return { ...record, status: 'revised' }
  }
  requireValue(entry.checked === (entry.mode === 'audio' ? 'heard' : 'read'), '需要本人确认已听或已读')
  if (entry.action === 'review') {
    requireValue(
      old?.status !== 'issue' && ['pending', 'stale', 'revised'].includes(prior),
      '需要先记修订或等待复核',
    )
    return { ...record, status: 'reviewed', reviewer: entry.reviewer, reviewedAt: entry.at }
  }
  requireValue(prior === 'reviewed', '未完成当前版本的初审')
  requireValue(person(old.reviewer) !== person(entry.reviewer), '复核人应与初审人不同')
  return {
    ...record,
    status: 'approved',
    reviewer: old.reviewer,
    reviewedAt: old.reviewedAt,
    verifier: entry.reviewer,
    verifiedAt: entry.at,
  }
}

function replay(ledger) {
  requireValue(ledger?.version === 1 && Array.isArray(ledger.events), '审听记录格式不正确')
  const result = new Map()
  let head = ''
  for (const event of ledger.events) {
    requireValue(ledgerEvent.safeParse(event).success, '历史记录字段或类型异常')
    const { hash, ...body } = event
    requireValue(event.previous === head && digest(body) === hash, '历史记录已损坏或顺序被改变')
    result.set(event.id, decision(result.get(event.id), event))
    head = hash
  }
  requireValue(ledger.head === head, '审听记录末尾不完整')
  return result
}

export function reviewState(rows, ledger) {
  const history = replay(ledger)
  const current = new Map()
  for (const { id, version } of rows) {
    const old = history.get(id)
    requireValue(!current.has(id), '审听目录含重复行')
    current.set(
      id,
      !old
        ? { id, version, status: 'pending', head: '' }
        : old.version === version
          ? old
          : {
              id,
              version,
              status: 'stale',
              head: old.head,
              lastAction: old.lastAction,
              lastReviewer: old.lastReviewer,
              lastNote: old.lastNote,
              lastIssue: old.lastIssue,
              previousVersion: old.version,
              previousStatus: old.status,
            },
    )
  }
  return current
}

const list = (a = []) => a.join(' / ')
export function sheetRow(row, state) {
  const out = {}
  for (const k of fields) out[k] = String(row[k] ?? '')
  for (const k of ['head', 'status', 'lastAction', 'lastReviewer', 'lastIssue', 'lastNote'])
    out[k] = state[k] ?? ''
  for (const k of mutable) out[k] = ''
  out.risks = list(row.risks)
  out.tracks = list(
    (row.tracks ?? []).map((p) => p.question + ' ' + p.startMs + '–' + p.endMs + 'ms ' + p.track),
  )
  out.locations = list(
    (row.uses ?? []).map((u) =>
      [u.question, u.component, u.option ? '原序' + u.option : '', u.position ? '播序' + u.position : '']
        .filter(Boolean)
        .join(' '),
    ),
  )
  return out
}

export function applyDecisions(rows, ledger, entries, now = Date.now()) {
  requireValue(Array.isArray(entries), '必须提交审听行数组')
  const history = replay(ledger)
  const byId = new Map(rows.map((r) => [r.id, r]))
  const seen = new Set(),
    updated = { ...ledger, events: [...ledger.events] }
  const current = reviewState(rows, ledger)
  for (const [i, input] of entries.entries()) {
    try {
      requireValue(input && typeof input === 'object' && !Array.isArray(input), '记录不是对象')
      const row = byId.get(input.id)
      requireValue(row, '未知行号')
      requireValue(!seen.has(row.id), '同一批次有重复行')
      seen.add(row.id)
      const expected = sheetRow(row, current.get(row.id))
      requireValue(
        [...keys, 'action'].every((k) => Object.hasOwn(input, k)),
        '缺少行号、版本、历史指针或操作',
      )
      for (const [k, v] of Object.entries(input)) {
        requireValue(Object.hasOwn(expected, k) && typeof v === 'string', '未知字段或字段类型错误')
        if (input.action && !mutable.includes(k))
          requireValue(v === expected[k], '原文、版本或历史已变化，请重新导出')
      }
      if (!input.action) {
        requireValue(!mutable.some((k) => input[k]), '已填写内容但没有操作')
        continue
      }
      const projected = Object.fromEntries([...keys, ...mutable].map((k) => [k, input[k] ?? '']))
      const parsed = inputs.safeParse(projected)
      requireValue(parsed.success, '请核对身份、日期、操作与问题分类')
      requireValue(Date.parse(input.at) <= now, '不能提交未来时间')
      const target = {
        source: row.source,
        text: row.text,
        key: row.key ?? '',
        part: row.part ?? 0,
        sha256: row.sha256 ?? '',
      }
      const body = { ...parsed.data, mode: row.mode, target, previous: updated.head }
      const event = { ...body, hash: digest(body) }
      history.set(row.id, decision(history.get(row.id), event))
      updated.events.push(event)
      updated.head = event.hash
    } catch (error) {
      throw Error('审听表第 ' + (i + 1) + ' 条，' + error.message)
    }
  }
  requireValue(updated.events.length > ledger.events.length, '没有填写任何操作，记录未变更')
  return updated
}

export function summarize(rows, state, ledger) {
  const counts = {},
    groups = {},
    history = replay(ledger)
  const removed = [...history.keys()].filter((id) => !state.has(id))
  const open = []
  for (const row of rows) {
    const record = state.get(row.id)
    const group = row.lexicon ? row.level + '-' + row.lexicon : row.scope + '-' + row.mode
    const count = (groups[group] ??= { total: 0, approved: 0 })
    count.total++
    const status = record.status
    counts[status] = (counts[status] ?? 0) + 1
    if (status === 'approved') count.approved++
    if (['issue', 'stale', 'revised'].includes(status))
      open.push({
        id: row.id,
        status,
        previousVersion: record.previousVersion,
        version: row.version,
        previousStatus: record.previousStatus,
        issue: record.lastIssue,
        note: record.lastNote,
      })
  }
  return {
    version: 1,
    coverage: {
      words: rows.filter((r) => r.lexicon === 'word').length,
      examples: rows.filter((r) => r.lexicon === 'example').length,
      missingAccent: rows.filter((r) => r.lexicon === 'word' && r.accent === '').map((r) => r.id),
      scenes: rows.filter((r) => r.scope === 'scene').length,
      shortQuestions: new Set(rows.filter((r) => r.scope === 'trial').map((r) => r.question)).size,
      fullQuestions: new Set(
        rows
          .filter((r) => r.scope === 'exam')
          .flatMap((r) => r.uses.map((u) => u.question))
          .filter((q) => /^N1[BC]?-\d+$/.test(q)),
      ).size,
      printOnly: rows.filter((r) => r.mode === 'text').length,
    },
    positions: rows.length,
    audio: rows.filter((r) => r.mode === 'audio').length,
    events: ledger.events.length,
    ledgerHead: ledger.head,
    counts,
    groups,
    open,
    removed,
    completed: rows.length > 0 && rows.length === counts.approved,
  }
}

function escapeCSV(value) {
  // Prevent formula evaluation in spreadsheet editors without changing JSON.
  const guarded = /^'*\s*[=+\-@\t\r]/u.test(value) ? "'" + value : value
  return '"' + guarded.replaceAll('"', '""') + '"'
}
export function toCSV(sheet) {
  return (
    '\uFEFF' +
    [fields.join(','), ...sheet.map((r) => fields.map((k) => escapeCSV(r[k])).join(','))].join('\r\n') +
    '\r\n'
  )
}

// RFC 4180 quoting, CRLF and LF. Fail closed on truncated edits, changed
// headings, or spreadsheets which silently split a quoted comment.
export function fromCSV(text) {
  const raw = text.replace(/^\uFEFF/, '')
  let quoted = false,
    closed = false,
    cell = '',
    line = []
  const records = []
  function push() {
    line.push(cell)
    cell = ''
    closed = false
  }
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]
    if (quoted) {
      if (c === '"' && raw[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') {
        quoted = false
        closed = true
      } else cell += c
    } else if (c === ',') push()
    else if (c === '\r' || c === '\n') {
      push()
      if (c === '\r' && raw[i + 1] === '\n') i++
      if (line.length > 1 || line[0] !== '') records.push(line)
      line = []
    } else if (closed) throw Error('CSV 引号后有多余文字')
    else if (c === '"') {
      requireValue(!cell, 'CSV 引号位置异常')
      quoted = true
    } else cell += c
  }
  requireValue(!quoted, 'CSV 引号未闭合')
  if (line.length || cell || closed) {
    push()
    records.push(line)
  }
  const header = records.shift()
  requireValue(
    header?.length === fields.length &&
      new Set(header).size === fields.length &&
      header.every((k) => fields.includes(k)),
    'CSV 表头有改动或重复',
  )
  return records.map((values, i) => {
    requireValue(values.length === header.length, 'CSV 第 ' + (i + 1) + ' 条列数不正确')
    return Object.fromEntries(
      header.map((k, n) => {
        let s = values[n]
        if (/^'+\s*[=+\-@\t\r]/u.test(s)) s = s.slice(1)
        return [k, s]
      }),
    )
  })
}
