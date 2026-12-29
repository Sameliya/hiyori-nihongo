// Shared by the browser preview and the server. Keep it independent of React,
// Node, the user profile and the service's private configuration.
const omitted = '〔已隐去〕'
const contact = [
  /(?:https?:\/\/|www\.)[^\s「」『』。、，！？]+/giu,
  /[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,100}@[a-z0-9-]+(?:\.[a-z0-9-]+)+/giu,
  /(?:bearer\s+|sk-|aiza|gh[pors]_|github_pat_)[a-z0-9._~+/-]{8,}=*/giu,
  /(?:api[ _-]?key|password|passcode|密码|密钥|パスワード)\s*[:=]\s*[^\s「」『』。、，！？]+/giu,
  /〒\s*\d{3}[- ]?\d{4}/gu,
  /(?:\+?\d[\s().-]{0,3}){7,}\d[xX]?/gu,
]
const unsafe =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ud800-\udfff\ufeff]/u
const japanese = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const length = (value) => [...value].length

export function redactWriting(text) {
  // Fold common full-width characters only in the search copy. The preview
  // and the quote matcher retain the learner's original spelling.
  const normalized = text
    .replace(/[！-～]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[－‐‑‒–—−]/gu, '-')
    .replace(/([a-z0-9-])。(?=[a-z0-9])/giu, '$1.')
  const ranges = []
  for (const re of contact) {
    for (const match of normalized.matchAll(re)) ranges.push([match.index, match.index + match[0].length])
  }
  if (!ranges.length) return text
  let out = '',
    end = 0
  for (const [i, j] of ranges.sort((a, b) => a[0] - b[0])) {
    if (i >= end) out += text.slice(end, i) + omitted
    end = Math.max(end, j)
  }
  return out + text.slice(end)
}

function exactObject(v, keys) {
  return (
    v !== null &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    Object.keys(v).length === keys.length &&
    keys.every((key) => Object.hasOwn(v, key))
  )
}
export function writingIssue(type, text) {
  const limit = type === '作文' ? 5000 : 900
  if (typeof text !== 'string' || text.length > limit * 2 || length(text) > limit)
    return '这次最多送审 ' + limit + ' 字，请选一小段再试。'
  if (unsafe.test(text)) return '文中有无法显示的字符，请检查后再试。'
  if (!japanese.test(text.replaceAll(omitted, ''))) return '先写一句日语，再来核对。'
  return ''
}

export function parseWriting(body) {
  if (
    !exactObject(
      body,
      body?.required === undefined ? ['day', 'type', 'text'] : ['day', 'type', 'text', 'required'],
    )
  )
    return null
  const { day, type, text, required } = body
  if (!Number.isInteger(day) || day < 1 || day > 100 || !['造句', '翻译', '作文'].includes(type))
    return null
  if (
    required !== undefined &&
    (type !== '造句' || !Number.isInteger(required) || required < 0 || required > 99)
  )
    return null
  if (writingIssue(type, text)) return null
  const preview = redactWriting(text).trim()
  if (writingIssue(type, preview)) return null
  return { day, type, text: preview, ...(required === undefined ? {} : { required }) }
}

export const writingAreas = ['助词', '敬语', '语气', '搭配', '语法', '题意', '书写']

function plain(value, maximum, empty = false) {
  return (
    typeof value === 'string' &&
    value.length <= maximum * 2 &&
    length(value) <= maximum &&
    (empty || !!value.trim()) &&
    value.trim() === value &&
    !unsafe.test(value) &&
    !/[\r\n\t<>`]/u.test(value) &&
    !value.includes(omitted) &&
    redactWriting(value) === value
  )
}
function note(value, max) {
  return (
    plain(value, max) &&
    /\p{Script=Han}/u.test(value) &&
    !/(?:得分|评分|成绩|估分|打分)\s*[:：为是]?\s*[0-9０-９]|(?:通过|合格|达到|考过)\s*(?:JLPT\s*)?N[1-5]|N[1-5]\s*(?:通过|合格|水平)/iu.test(
      value,
    )
  )
}

// Checks quote provenance and bounds on local edits. No whole-text rewrite,
// grade, fabricated offset, rich HTML, or provider-specific metadata enters the UI.
export function parseFeedback(value, submitted) {
  if (
    !exactObject(value, ['summary', 'edits', 'practice']) ||
    !note(value.summary, 100) ||
    !note(value.practice, 100) ||
    !Array.isArray(value.edits) ||
    value.edits.length > 3 ||
    typeof submitted !== 'string'
  )
    return null
  const seen = []
  for (let i = submitted.indexOf(omitted); i >= 0; i = submitted.indexOf(omitted, i + omitted.length)) {
    seen.push([i, i + omitted.length])
  }
  const edits = []
  for (const entry of value.edits) {
    if (!exactObject(entry, ['area', 'from', 'to', 'why'])) return null
    const { area, from, to, why } = entry
    if (
      !writingAreas.includes(area) ||
      !plain(from, 56) ||
      !plain(to, 72, true) ||
      !note(why, 120) ||
      from === to ||
      length(to) > length(from) + 16
    )
      return null
    const start = submitted.indexOf(from),
      end = start + from.length
    if (start < 0 || submitted.lastIndexOf(from) !== start || seen.some(([i, j]) => i < end && start < j))
      return null
    const a = [...from],
      b = [...to]
    let prefix = 0,
      suffix = 0
    while (prefix < Math.min(a.length, b.length) && a[prefix] === b[prefix]) prefix++
    while (suffix < Math.min(a.length, b.length) - prefix && a.at(-1 - suffix) === b.at(-1 - suffix))
      suffix++
    if (Math.max(a.length, b.length) - prefix - suffix > 20) return null
    seen.push([start, end])
    edits.push({ area, from, to, why })
  }
  edits.sort((a, b) => submitted.indexOf(a.from) - submitted.indexOf(b.from))
  return { summary: value.summary, edits, practice: value.practice }
}
