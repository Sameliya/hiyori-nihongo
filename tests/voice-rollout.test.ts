import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { bossDays, wordId, type Course } from '../src/lib/course'
import { chapters, chapterFor } from '../src/story/chapters'
import { chapterLines, vocabularyLines, type Tape } from '../scripts/vertex-plan'
import { examLines } from '../scripts/vertex-exams'
import {
  rolloutLines,
  rolloutPlan,
  rolloutReport,
  selectChapters,
  type ChapterPlan,
} from '../scripts/voice-rollout'
import { assessChapters, inventory, missingLines, type Inventory } from '../scripts/voice-rollout-status'
import { parseCourses } from '../scripts/parse'
import { weekSource, weeklyAudioKey } from '../scripts/weekly'

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
const plans = rolloutPlan()
const all = plans.flatMap((p) => p.tapes)
const keys = new Map(all.map((t) => [t.key, t]))
const lessons: Course[] = read('public/library.json').courses
const base = [...chapterLines(), ...vocabularyLines(), ...examLines()]
const sourceKeys = new Set([
  ...base.map((t) => t.key),
  ...Object.keys(read('public/trial-voice/texts.json')),
])
const voiceWords = new Set(Object.keys(read('public/vertex-voice/manifest.json').voices))

test('第 3–17 章按站号固定排队，分批合在一起与全量计划一致，无基准或重复键', () => {
  assert.equal(sourceKeys.size, 1082)
  assert.equal(all.length, 3192)
  assert.equal(keys.size, all.length)
  assert.deepEqual(
    plans.map((p) => p.id),
    chapters.slice(2).map((c) => c.id),
  )
  assert.deepEqual(
    plans.flatMap((p) => Array.from({ length: p.end - p.start + 1 }, (_, i) => p.start + i)),
    Array.from({ length: 89 }, (_, i) => 12 + i),
  )
  for (const t of all) assert(!sourceKeys.has(t.key), t.key)
  assert.deepEqual(rolloutLines('all'), all)
  assert.deepEqual(rolloutLines('naha'), rolloutLines('03'))
  assert.deepEqual(rolloutLines('tokyo,naha,naha'), [...plans[0].tapes, ...plans.at(-1)!.tapes])
  for (const bad of [
    '',
    '01',
    'hakata',
    'unzen',
    'naha,',
    '3.0',
    '__proto__',
    '18',
    '1e1',
    '../private',
  ]) {
    assert.throws(() => selectChapters(plans, bad))
  }
})

test('课件、词例和来信完整保留实际播放键，日文逐字对照原稿', () => {
  const originals = readdirSync('content/courses')
    .filter((f) => /^\d+-\d+\.txt$/.test(f))
    .sort()
    .flatMap((f) => parseCourses('content/courses/' + f))
  assert.equal(originals.length, 100)
  const published = new Set([
    ...readdirSync('src/data')
      .filter((f) => /^voice-.+\.json$/.test(f))
      .flatMap((f) => Object.keys(read('src/data/' + f))),
    ...['travel', 'duty', 'weekly'].flatMap((name) =>
      Object.keys(read('public/' + name + '-voice/index.json')),
    ),
  ])
  for (const t of all) assert(published.has(t.key), t.key)
  const text = (t: Tape) => t.parts.map((p) => p.text).join('')
  for (const p of plans) {
    const chapter = chapterFor(p.start)
    assert.equal(text(keys.get(chapter.letter)!), chapter.letter)
    for (const d of lessons.slice(p.start - 1, p.end)) {
      const original = originals[d.day - 1]
      const lines = d.listen.map((t) => t.jp)
      assert.deepEqual(
        lines,
        original.listen.map((t) => t.jp),
      )
      for (const field of ['japanese', 'grammar', 'speak', 'translation'] as const)
        assert.deepEqual(d[field], original[field])
      assert.deepEqual(
        d.words.map((w) => [wordId(w), w.example]),
        original.words.map((w) => [wordId(w), w.example]),
      )
      for (const key of [...lines, d.japanese, d.speak[1], d.translation[1], d.grammar.example]) {
        const tape = keys.get(key)!
        assert.equal(text(tape), key)
        assert.equal(tape.day, d.day)
      }
      const actors = lines.map((key) => keys.get(key)!.parts[0].role)
      assert.equal(new Set(actors).size, 2)
      actors.forEach((actor, i) => assert.equal(actor, actors[i % 2]))
      for (const w of d.words) {
        const tape = keys.get(wordId(w))!
        assert.equal(tape.group, 'word')
        assert.equal(text(tape), w.term)
        assert.equal(tape.parts[0].spoken ?? w.term, w.reading)
        assert.equal(text(keys.get(w.example)!), w.example)
      }
    }
  }
  assert.equal(plans.flatMap((c) => c.required).filter((r) => r.uses.length > 1).length, 6)
  assert.deepEqual(
    plans[0].required.find((r) => r.tape.key === '切符を見せてください。')?.uses.map((u) => u.group),
    ['conversation', 'example'],
  )
})

test('跨章周测由原站生成一次，宿主章仍需核查全部录音；所有值班和回电都保留原文', () => {
  const every = new Map([...base, ...all].map((t) => [t.key, t]))
  for (const p of plans) {
    const duty = read('content/duty/' + p.id + '.json')
    for (const kind of ['call', 'later']) {
      const t = keys.get('duty:' + p.id + ':' + kind)!
      assert.equal(t.day, duty.day)
      assert.equal(t.parts.map((l) => l.text).join(''), duty[kind].script.join(''))
      assert.equal(new Set(t.parts.map((l) => l.role)).size, duty[kind].script.length > 1 ? 2 : 1)
    }
    for (const end of bossDays.filter((n) => n >= p.start && n <= p.end)) {
      const items = weekSource(end).items.filter((v) => v.bank === '听力')
      for (const item of items) {
        const key = weeklyAudioKey(item.day)
        const t = every.get(key)!
        assert.equal(t.parts.map((l) => l.text).join(''), item.material.join(''))
        assert(p.required.some((r) => r.tape.key === key))
        assert(
          p.required.some(
            (r) =>
              r.tape.key === key &&
              r.owner === (sourceKeys.has(key) ? 'baseline' : chapterFor(item.day).id),
          ),
        )
      }
    }
  }
  assert.deepEqual(
    plans.flatMap((c) => c.dependencies.map((d) => [c.id, d.owner, d.key])),
    [
      ['naha', 'baseline', 'weekly:10'],
      ['naha', 'baseline', 'weekly:13'],
      ['aizome', 'kurashiki', 'weekly:38'],
      ['yokohama', 'gokayama', 'weekly:59'],
      ['gunma', 'otaru', 'weekly:80'],
    ],
  )
})

test('两人对话、双篇阅读、时间和人名各有对应声线或读音', () => {
  for (const t of all) {
    assert(t.parts.length > 0)
    for (const [i, line] of t.parts.entries()) {
      assert(voiceWords.has(line.role))
      assert(line.text.trim())
      assert(line.text.length <= 250)
      assert.equal(line.pause === 0, i === t.parts.length - 1)
      assert([0, 230, 430, 470].includes(line.pause))
      if (line.spoken) assert(!/[a-zA-Z0-9０-９]/.test(line.spoken))
      if (t.group === 'reading') {
        assert.equal(line.text.split('「').length, line.text.split('」').length)
        assert.equal(line.text.split('『').length, line.text.split('』').length)
      }
    }
  }
  const assigned = (day: number) => lessons[day - 1].listen.map((l) => keys.get(l.jp)!.parts[0].role)
  assert.deepEqual(assigned(100), ['rin', 'tanaka', 'rin', 'tanaka', 'rin', 'tanaka'])
  assert.equal(assigned(74)[1], 'clerk')
  for (const day of [81, 91]) assert.equal(assigned(day)[0], 'rin')
  const reading = (day: number) => keys.get(lessons[day - 1].japanese)!.parts
  assert.deepEqual([...new Set(reading(91).map((p) => p.role))], ['reporter', 'rin', 'young'])
  assert.deepEqual([...new Set(reading(99).map((p) => p.role))], ['reporter', 'guide'])
  assert.equal(reading(100)[0].role, 'rin')
  assert.match(keys.get('duty:naha:later')!.parts[0].spoken!, /みきです/)
  assert.match(keys.get(lessons[48].listen[3].jp)!.parts[0].spoken!, /じゅっぷん/)
  assert(keys.get('duty:theatre:call')!.parts.some((l) => l.spoken?.includes('じゅうぶん聞こえる')))
})

test('当前包中未配和待复核分开列出，无证据时不开放，已配键不进补录清单', async () => {
  const missing = missingLines(plans)
  const report = await rolloutReport({ details: true })
  assert.equal(report.totals.planned.keys, 3192)
  assert.equal(report.totals.requiredKeys, 3194)
  assert.equal(report.totals.gap.keys, missing.length)
  assert.equal(report.totals.openChapters, 0)
  assert.equal(report.commercial, 'closed')
  for (const ch of report.chapters) {
    assert.equal(ch.commercial, 'closed')
    assert.equal(ch.requiredKeys, ch.missing + ch.outdated + ch.unreviewed + ch.unverified + ch.approved)
    assert.equal(ch.entries?.length, ch.requiredKeys)
    assert.equal(ch.approved, 0)
    for (const e of ch.entries ?? [])
      if (e.status === 'unreviewed') assert(!missing.some((t) => t.key === e.key))
  }
  assert(!missing.some((t) => t.key === 'weekly:13'))
  const blank = await rolloutReport({ source: 'tests/no-such-rollout-directory', chapter: 'naha' })
  assert.equal(blank.totals.gap.keys, 137)
  assert.equal(blank.commercial, 'closed')
})

test('模拟已复核片段，少一个依赖、脚本或说话人不符、字节改变都拒绝开放', () => {
  const src = inventory()
  // Arbitrary in-memory sentinels, never playable media or review records.
  const pack = Buffer.alloc(666, 13)
  const index: Inventory['index'] = {}
  const clips: Inventory['manifest']['clips'] = {}
  const digest = (a: string | Uint8Array) => createHash('sha256').update(a).digest('hex')
  const rows = plans[0].required.filter((r) => r.owner === 'baseline')
  const plan: ChapterPlan = { ...plans[0], tapes: [], required: rows }
  for (const [i, { tape }] of rows.entries()) {
    const from = i * 333
    pack[from] = 255
    index[tape.key] = [from, 333]
    const item = structuredClone(src.manifest.clips[tape.key])
    item.sha256 = digest(pack.subarray(from, from + 333))
    clips[tape.key] = item
  }
  const files: Inventory = {
    index,
    bytes: pack.length,
    manifest: { ...src.manifest, clips, sha256: digest(pack) },
  }
  const approved = new Set(rows.map((r) => r.tape.key))
  const check = (x: Inventory, sign = approved, bytes = pack) =>
    assessChapters([plan], x, sign, bytes).chapters[0]
  assert.equal(check(files).commercial, 'open')
  assert.equal(check(files, new Set(['weekly:13'])).commercial, 'closed')
  assert.equal(check(files, approved, Buffer.alloc(666)).commercial, 'closed')
  assert.equal(check({ ...files, index: {} }).missing, 2)
  for (const mutate of [
    (s: Inventory) => {
      s.manifest.clips['weekly:13'].parts[0].speaker = 'elder'
    },
    (s: Inventory) => {
      s.manifest.clips['weekly:13'].parts[0].script = digest('changed')
    },
    (s: Inventory) => {
      s.manifest.clips['weekly:13'].parts[0].pause = 0
    },
    (s: Inventory) => {
      s.manifest.voices.clerk = 'Unknown'
    },
    (s: Inventory) => {
      s.index['weekly:13'] = [100000, 200]
    },
    (s: Inventory) => {
      s.manifest.clips['weekly:13'].sha256 = digest('stale')
    },
  ]) {
    const changed = structuredClone(files)
    mutate(changed)
    assert.equal(check(changed).commercial, 'closed')
  }
})

test('CLI 可单独导出录音单，发布检查在缺少签核时返回非零', () => {
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, ['--import', 'tsx', 'scripts/voice-rollout.ts', ...args], {
      encoding: 'utf8',
      maxBuffer: 8000000,
    })
  const chapter = cli('--chapter', 'naha')
  assert.equal(chapter.status, 0, chapter.stderr)
  assert.deepEqual(JSON.parse(chapter.stdout), plans[0].tapes)
  const gate = cli('--chapter', '03', '--commercial')
  assert.equal(gate.status, 1)
  assert.equal(JSON.parse(gate.stdout).commercial, 'closed')
  const missing = cli('--chapter', 'naha', '--missing')
  assert.equal(missing.status, 0, missing.stderr)
  assert.deepEqual(JSON.parse(missing.stdout), missingLines([plans[0]]))
  assert.notEqual(cli('--chapter', 'invalid').status, 0)
})
