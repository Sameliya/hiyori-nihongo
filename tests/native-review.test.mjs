// No synthetic decision below is ever applied to a project recording.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildCatalog, riskLabels, versionRow } from '../scripts/native-review-catalog.mjs'
import {
  digest,
  clipSignature,
  makeEvidence,
  approvedRecordingKeys,
} from '../scripts/native-review-evidence.mjs'
import {
  applyDecisions,
  emptyLedger,
  reviewState,
  sheetRow,
  toCSV,
  fromCSV,
  summarize,
} from '../scripts/native-review-log.mjs'
import { run } from '../scripts/native-review.mjs'

const manifest = {
  model: 'fixture',
  provider: 'test',
  rate: 24000,
  voices: { a: 'fixture A', b: 'fixture B' },
  clips: {
    fixture: {
      sha256: digest('test string only'),
      parts: [
        { speaker: 'a', take: 0 },
        { speaker: 'b', take: 0 },
      ],
    },
  },
}
const rows = [0, 1].map((part) =>
  versionRow({
    id: 'fictional-' + part,
    key: 'fixture',
    scope: 'fixture',
    source: 'fixtures/test',
    mode: 'audio',
    part,
    pack: 'public/vertex-voice/data.pack',
    sha256: manifest.clips.fixture.sha256,
    text: part ? '架空の行。' : 'あ、「架空,の"行"」\n次の行。',
    clipSignature: clipSignature(manifest, 'fixture'),
  }),
)
const sheet = (target, ledger) => {
  const s = reviewState(target, ledger)
  return target.map((r) => sheetRow(r, s.get(r.id)))
}
const review = { action: 'review', reviewer: 'テスト一', at: '2001-01-01T00:00:00Z', checked: 'heard' }
const verify = { ...review, action: 'verify', reviewer: 'テスト二', at: '2001-01-02T00:00:00Z' }
const submit = (ledger, entry, target = rows) =>
  applyDecisions(
    target,
    ledger,
    sheet(target, ledger).map((row) => ({ ...row, ...entry })),
  )

test('published catalogue binds N5/N4 vocabulary, scene cues, N1 audio and screen-only choices', () => {
  const catalogue = buildCatalog(),
    all = catalogue.rows
  assert.equal(new Set(all.map((r) => r.id)).size, all.length)
  assert(
    all.every(
      (r) =>
        !r.source.startsWith('/') &&
        digest(Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'version'))) === r.version,
    ),
  )
  const legacy = all.filter((r) => r.group === 'legacy')
  assert(legacy.every((r) => r.endMs === null && r.bytes > 0 && r.sha256.length === 64))
  for (const [level, count] of [
    ['N5', 193],
    ['N4', 275],
  ]) {
    const terms = all.filter((r) => r.level === level && r.lexicon === 'word')
    assert.equal(terms.length, count)
    assert.equal(all.filter((r) => r.level === level && r.lexicon === 'example').length, count)
    assert(terms.every((r) => r.mora && r.reading && r.accentSource && r.meaning))
  }
  const cards = all.filter((r) => r.lexicon === 'word' && ['N5', 'N4'].includes(r.level))
  assert(cards.find((r) => r.term === '私').accent === 0)
  assert(cards.find((r) => r.term === 'おはようございます').risks.includes('无调型资料'))
  assert.equal(all.filter((r) => r.scope === 'accent').length, 5)
  assert(all.filter((r) => r.scope === 'accent').every((r) => /^[HL]{3}$/.test(r.pitch)))
  const scene = all.filter((r) => r.scope === 'scene')
  assert(
    scene.length >= 112 &&
      scene.some((r) => r.group === 'letter') &&
      scene.some((r) => r.group === 'weekly'),
  )
  const exams = all.filter((r) => r.scope === 'exam')
  const trials = all.filter((r) => r.scope === 'trial')
  assert.equal(exams.filter((r) => r.mode === 'audio').length, 700)
  assert.equal(trials.filter((r) => r.mode === 'audio').length, 275)
  assert.equal(exams.filter((r) => r.mode === 'text').length, 168)
  assert.equal(trials.filter((r) => r.mode === 'text').length, 96)
  assert.equal(new Set(trials.map((r) => r.question)).size, 36)
  assert.equal(trials.find((r) => r.key === 'trial:archive:0' && r.part === 0).startMs, 120)
  assert.equal(trials.filter((r) => r.component === '选项').length, 48)
  assert.equal(exams.filter((r) => r.component === '选项').length, 159)
  assert(all.filter((r) => r.mode === 'text').every((r) => !r.pack && !r.sha256 && !r.tracks))
  assert.equal(
    new Set(exams.flatMap((r) => r.uses.map((u) => u.question)).filter((k) => /^N1[BC]?-\d+$/.test(k)))
      .size,
    90,
  )
  assert(
    exams
      .filter((r) => r.mode === 'audio' && r.question.indexOf('-check') < 0)
      .every((r) => r.tracks.length && r.tracks.every((t) => t.endMs > t.startMs && t.endMs < 3300000)),
  )
  const linked = exams.find((r) => r.key === 'N1B-101:line:0')
  assert.equal(linked.tracks[0].question, 'N1B-100')
  assert.equal(linked.tracks[0].startMs, exams.find((r) => r.key === 'N1B-100:line:0').tracks[0].startMs)
  const multi = exams.find((r) => r.part === 1)
  const first = exams.find((r) => r.key === multi.key && r.part === 0)
  assert.equal(multi.startSample, first.endSample + first.pauseMs * 24)
  const state = reviewState(all, emptyLedger())
  assert.deepEqual(summarize(all, state, emptyLedger()).counts, { pending: all.length })
  assert.deepEqual(makeEvidence(catalogue.manifest, all, state).recordings, [])
  assert.deepEqual(fromCSV(toCSV(sheet(all, emptyLedger()))), sheet(all, emptyLedger()))
  // A future order by itself cannot silently create a sign-off target.
  const published = new Set(catalogue.volumes.flatMap((v) => Object.keys(v.manifest.clips)))
  assert.equal(new Set(all.filter((r) => r.volume).map((r) => r.key)).size, published.size)
})

test('risk labels include kana mora phenomena and negative or time-sensitive utterances', () => {
  assert(riskLabels('喫茶店', 'きっさてん').includes('促音'))
  assert(riskLabels('きょうしつ').includes('长音候选'))
  assert(riskLabels('ピッチャー').includes('拗音'))
  assert(riskLabels('三時には来ません').includes('否定或限定'))
  assert(riskLabels('三時には来ません').includes('数量或时点'))
})

test('history requires independent verification of all parts and rejects stale versions', () => {
  const initial = emptyLedger()
  const one = submit(initial, review)
  assert.equal(makeEvidence(manifest, rows, reviewState(rows, one)).recordings.length, 0)
  assert.throws(() => submit(one, { ...verify, reviewer: ' テスト一' }))
  assert.throws(() => submit(one, { ...verify, reviewer: review.reviewer }), /不同/)
  const some = applyDecisions(rows, one, [{ ...sheet(rows, one)[0], ...verify }])
  assert.equal(makeEvidence(manifest, rows, reviewState(rows, some)).recordings.length, 0)
  const both = submit(one, verify)
  const proof = makeEvidence(manifest, rows, reviewState(rows, both))
  assert.deepEqual([...approvedRecordingKeys(manifest, proof)], ['fixture'])
  assert.equal(approvedRecordingKeys(manifest, null).size, 0)
  const changed = rows.map((r, i) => (i ? versionRow({ ...r, text: '修正した架空の行' }) : r))
  const state = reviewState(changed, both)
  assert.equal(state.get('fictional-0').status, 'approved')
  assert.equal(state.get('fictional-1').status, 'stale')
  assert.equal(makeEvidence(manifest, changed, state).recordings.length, 0)
  const edited = structuredClone(manifest)
  edited.clips.fixture.parts[0].take = 1
  assert.equal(approvedRecordingKeys(edited, proof).size, 0)
  const invalid = structuredClone(proof)
  invalid.recordings[0].parts.pop()
  assert.equal(approvedRecordingKeys(manifest, invalid).size, 0)
  const tampered = structuredClone(both)
  tampered.events[0].reviewer = 'changed'
  assert.throws(() => reviewState(rows, tampered), /损坏/)
  const incomplete = structuredClone(both)
  incomplete.events.pop()
  assert.throws(() => reviewState(rows, incomplete), /末尾/)
  assert.equal(summarize(rows, reviewState(rows, both), both).completed, true)
})

test('issue, correction, fresh review, verification and reopening are separate events', () => {
  const issue = { ...review, action: 'issue', issue: 'reading', note: '架空の検証用コメント。' }
  const before = submit(emptyLedger(), issue)
  const changed = rows.map((r) => versionRow({ ...r, text: '修正後' }))
  assert.throws(() => submit(before, review, changed))
  const revised = submit(
    before,
    { ...issue, action: 'revision', issue: '', checked: '', note: '读音已改，待复听。' },
    changed,
  )
  assert.equal(reviewState(changed, revised).get(rows[0].id).status, 'revised')
  assert.throws(() => submit(revised, verify, changed))
  const done = submit(submit(revised, review, changed), verify, changed)
  const reopened = submit(done, { ...issue, at: '2001-01-03T01:02:03.004Z' }, changed)
  assert.equal(reviewState(changed, reopened).get(rows[0].id).status, 'issue')
  assert.equal(makeEvidence(manifest, changed, reviewState(changed, reopened)).recordings.length, 0)
})

test('import rejects duplicate and malformed rows, stale head, text changes and false attestation', () => {
  const empty = emptyLedger(),
    first = sheet(rows, empty)[0]
  const input = { ...first, ...review }
  for (const patch of [
    { id: 'bad' },
    { head: 'f'.repeat(64) },
    { text: '改写原文' },
    { reviewer: '' },
    { checked: 'read' },
    { status: 'approved' },
    { action: 'approved' },
    { action: 'verify' },
    { action: 'issue', issue: 'reading' },
    { action: '' },
    { at: '2001-02-30T00:00:00Z' },
    { at: '2999-01-01T00:00:00Z' },
    { score: '5' },
  ]) {
    assert.throws(() => applyDecisions(rows, empty, [{ ...input, ...patch }]))
  }
  assert.throws(() => applyDecisions(rows, empty, [input, input]), /重复/)
  const recorded = applyDecisions(rows, empty, [input])
  assert.throws(() => applyDecisions(rows, recorded, [input]), /历史/)
  assert.equal(
    applyDecisions(rows, recorded, [first, { ...sheet(rows, empty)[1], ...review }]).events.length,
    2,
  )
  const paper = [versionRow({ ...rows[0], mode: 'text' })]
  assert.throws(() => submit(empty, review, paper))
  assert.equal(submit(empty, { ...review, checked: 'read' }, paper).events.length, 1)
})

test('CSV supports quoted fields, protects formulas and rejects incomplete documents', () => {
  const data = sheet(rows, emptyLedger())
  data[0].note = '=2+3'
  data[1].note = '折行，"引号"。\n二行。'
  const encoded = toCSV(data)
  assert(encoded.includes("'=2+3"))
  assert.deepEqual(fromCSV(encoded), data)
  data[0].note = "'=保留引号"
  assert.deepEqual(fromCSV(toCSV(data)), data)
  assert.throws(() => fromCSV(encoded + '"unclosed'))
  assert.throws(() => fromCSV(encoded + 'invalid,row'))
  assert.throws(() => fromCSV(encoded.replace('id,version', 'id,id')))
})

test('CLI export is repeatable, rejects partial invalid imports and preserves edited worksheets', () => {
  const dir = mkdtempSync(join(tmpdir(), 'native-review-test-'))
  const author = () => ({ manifest, rows })
  const call = (...args) => run([...args, '--dir', dir], author)
  try {
    const first = call('export'),
      second = call('export')
    assert.deepEqual(first, second)
    const file = join(dir, first.worksheets[0])
    const editing = JSON.parse(readFileSync(file, 'utf8'))
    editing[0] = { ...editing[0], ...review }
    editing[1] = { ...editing[1], ...review, reviewer: '' }
    writeFileSync(file, JSON.stringify(editing))
    assert.throws(() => call('import', file))
    assert.equal(call('report').events, 0)
    assert.notDeepEqual(call('export').worksheets, first.worksheets)
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), editing)
    editing[1].reviewer = 'テスト三'
    const csv = join(dir, 'incoming.csv')
    writeFileSync(csv, toCSV(editing))
    assert.equal(call('import', '--input', csv).events, 2)
    assert.throws(() => call('import', csv))
    assert.equal(call('report').completed, false)
    assert.throws(() => run(['export', '--dir', 'scripts'], author), /仅允许/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
