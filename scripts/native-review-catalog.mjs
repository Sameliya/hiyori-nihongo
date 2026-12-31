// Offline authoring inventory. Read only published text, manifests and byte
// ranges for SHA-256. Never call the player, decode PCM, or run a voice task.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, readSync, openSync, closeSync } from 'node:fs'
import { packets } from '../content/trial/index.ts'
import { region, spokenOptions, wordId } from '../src/lib/course.ts'
import { recordingKeys } from '../src/lib/editions.ts'
import { high, mora } from '../src/lib/japanese.ts'
import { chapters } from '../src/story/chapters.ts'
import { parseCourses, parseExam } from './parse.ts'
import { reservePaper } from './reserve.ts'
import { chapterLines, vocabularyLines } from './vertex-plan.ts'
import { trialLines } from './vertex-trial.mjs'
import { south } from '../src/story/south.ts'
import { middle } from '../src/story/middle.ts'
import { north } from '../src/story/north.ts'
import { examLines, examSchedule } from './vertex-exams.ts'
import { trackPlacements } from './native-review-clock.mjs'
import { inventory as aivisInventory } from './aivis/plan.mjs'
import { verifyVolume } from './aivis/library.mjs'
import { clipSignature, digest, sha256 } from './native-review-evidence.mjs'

const read = (f) => readFileSync(f, 'utf8').replace(/^\uFEFF/, '')
const json = (f) => JSON.parse(read(f))
const vertex = 'public/vertex-voice/'
const journey = chapters.some((c) => existsSync('public/vertex-journey/' + c.id + '/manifest.json'))
  ? (await import('./voice-rollout.ts')).rolloutPlan()
  : []
const pad = (n) => String(n).padStart(2, '0')
const unique = (arr) => [...new Set(arr.filter(Boolean))]
const code = (s) => sha256(s).slice(0, 20)
const rateMs = (frames, rate) => Math.round((frames * 1000) / rate)
const coursesFile = (day) => {
  const r = region(day)
  return 'content/courses/' + pad(r.start) + '-' + pad(r.end) + '.txt'
}

function readDigest(path, range) {
  const [offset, bytes] = range
  assert(Number.isSafeInteger(offset) && offset >= 0 && Number.isSafeInteger(bytes) && bytes > 0)
  const fd = openSync(path, 'r')
  try {
    const buf = Buffer.alloc(bytes)
    let done = 0
    while (done < bytes) {
      const n = readSync(fd, buf, done, bytes - done, offset + done)
      assert(n > 0, '引用的片段超过包边界 ' + path)
      done += n
    }
    return sha256(buf)
  } finally {
    closeSync(fd)
  }
}

const accentMethods = {
  uni: 'UniDic',
  'uni-alt': 'UniDic 备选',
  jt: 'Open JTalk',
  'jt-pron': 'Open JTalk 读音',
  'jt-compound': 'Open JTalk 复合词估计',
  setting: '课内指定',
}
const risks = [
  ['促音', /[っッ]/u],
  ['拨音', /[んン]/u],
  ['拗音', /[ゃゅょャュョ]/u],
  [
    '长音候选',
    /ー|[あかがさざただなはばぱまやゃらわ]あ|[いきぎしじちぢにひびぴみりえけげせぜてでねへべぺめれ]い|[うくぐすずつづぬふぶぷむゆゅるおこごそぞとどのほぼぽもよょろ]う|[えけげせぜてでねへべぺめれ]え|[おこごそぞとどのほぼぽもよょろ]お/u,
  ],
  ['数量或时点', /[一二三四五六七八九十百千万何〇\d々]|時|午後|午前|昨|週|月曜|今朝|明日|あした|きょう/u],
  ['否定或限定', /ない|なかっ|なく|ません|ずに|しか|だけ|以外|限り|なけれ|なきゃ|わけに/u],
  ['决定或转折', /先に|まず|やっぱり|結局|ところが|ことに|じゃあ|それなら|ようか|むしろ/u],
]
export function riskLabels(text, reading = '') {
  const joined = (text + ' ' + reading).replace(/[ァ-ヶ]/gu, (c) =>
    String.fromCharCode(c.charCodeAt(0) - 96),
  )
  return risks.filter(([, pattern]) => pattern.test(joined)).map(([tag]) => tag)
}

function lessonIndex(keys) {
  const courses = json('public/library.json').courses
  assert.deepEqual(
    courses.map((c) => c.day),
    Array.from({ length: 100 }, (_, i) => i + 1),
  )
  const originals = unique(courses.map((c) => coursesFile(c.day))).flatMap((file) => parseCourses(file))
  const core = new Map(
    read('content/lexicon/core.tsv')
      .trimEnd()
      .split(/\r?\n/u)
      .map((s, i) => {
        const [term, reading, , , , a, method] = s.split('|')
        return [
          term + '・' + reading,
          { accent: Number(a), method, source: 'content/lexicon/core.tsv#L' + (i + 1) },
        ]
      }),
  )
  const freq = new Map()
  for (const line of read('content/lexicon/frequency.tsv').trimEnd().split(/\r?\n/u)) {
    const [term, , corpus, course] = line.split('\t')
    freq.set(term, (freq.get(term) ?? 0) + Number(corpus) + 20 * Number(course))
  }
  const legacy = new Map()
  const selected = new Set(courses.flatMap((c) => c.words.flatMap((w) => [wordId(w), w.example])))
  for (const name of readdirSync('src/data')
    .filter((n) => /^voice-.*\.json$/.test(n))
    .sort()) {
    const refs = json('src/data/' + name)
    const keys = Object.keys(refs).filter((key) => selected.has(key))
    if (!keys.length) continue
    const params = json('content/' + name)
    for (const key of keys) {
      assert(params[key], '缺少合成参数 ' + key)
      legacy.set(key, {
        pack: 'public/voice/' + name.slice(6, -5) + '.pack',
        range: refs[key],
        args: params[key],
        source: 'content/' + name,
      })
    }
  }
  const homophones = new Map()
  for (const c of courses)
    for (const w of c.words) {
      if (!homophones.has(w.reading)) homophones.set(w.reading, [])
      homophones.get(w.reading).push(w.term)
    }
  const scenes = new Map(),
    lexicon = new Map()
  for (const c of courses) {
    const day = c.day,
      src = coursesFile(day) + '#D' + day
    const original = originals.find((o) => o.day === day)
    assert(original)
    assert.deepEqual(
      c.words.map(({ accent, ...w }) => w),
      original.words,
      '课内词表未同步 ' + day,
    )
    for (const [i, w] of c.words.entries()) {
      const k = wordId(w),
        legacyWord = legacy.get(k)
      if (day > 35 && !keys.has(k) && !keys.has(w.example)) continue
      assert(legacyWord && legacy.has(w.example), k)
      const dictionary = core.get(k)
      const sources = []
      if (dictionary) {
        const method =
          accentMethods[dictionary.method] ?? dictionary.method.replace('zhw-', '中文维基词典东京调 ')
        sources.push(method + ' ' + dictionary.accent + ' 型 ' + dictionary.source)
      }
      if (w.accent != null) sources.push('课件 ' + w.accent + ' 型 public/library.json#D' + day)
      if (legacyWord.args.accent != null)
        sources.push('旧合成参数 ' + legacyWord.args.accent + ' 型 ' + legacyWord.source)
      const accents = unique(
        [w.accent, dictionary?.accent, legacyWord.args.accent].map((a) => (a == null ? '' : String(a))),
      )
      const accent = w.accent ?? dictionary?.accent ?? legacyWord.args.accent ?? null
      const units = mora(w.reading)
      if (accent != null) assert(Number.isInteger(accent) && accent >= 0 && accent <= units.length, k)
      const same = homophones.get(w.reading).filter((v) => v !== w.term)
      const extra = unique([
        accents.length > 1 && '调型依据冲突',
        !sources.length && '无调型资料',
        same.length && '同音词',
        accent === 0 && '平板',
        accent === units.length && '尾高',
        dictionary?.method === 'jt-compound' && '复合词估计',
      ])
      for (const item of ['word', 'example']) {
        const key = item === 'word' ? k : w.example
        if (day > 35 && !keys.has(key)) continue
        assert(!lexicon.has(key), '同一词卡存在多个来源 ' + key)
        lexicon.set(key, {
          id: 'D' + pad(day) + '-W' + pad(i + 1) + '-' + item,
          lexicon: item,
          level: region(day).level,
          day,
          source: src + '.W' + (i + 1),
          subject: c.title,
          term: w.term,
          reading: w.reading,
          meaning: w.zh,
          example: w.example,
          frequency: freq.get(w.term) ?? 0,
          accent: accent ?? '',
          accentSource: sources.join(' / ') || '未提供',
          mora: units.join('・'),
          pitch: accent == null ? '' : units.map((_, i) => (high(i, accent) ? 'H' : 'L')).join(''),
          homophones: same.join('、'),
          extra,
          legacy: legacy.get(key),
        })
      }
    }

    const scene = (text, tag, slot) => {
      if (!scenes.has(text)) scenes.set(text, [])
      scenes.get(text).push({ source: src + '.' + tag, slot, day, subject: c.title })
    }
    for (const field of ['listen', 'speak', 'grammar', 'translation', 'japanese'])
      assert.deepEqual(c[field], original[field])
    c.listen.forEach((line, i) => scene(line.jp, 'L' + (i + 1), '对话'))
    scene(c.japanese, 'R', '短文')
    scene(c.speak[1], 'P', '口语')
    scene(c.grammar.example, 'G', '语法')
    scene(c.translation[1], 'T', '翻译')
    scene(c.essay[2], 'E', '写作范例')
  }
  return { scenes, lexicon }
}

function sourceForScene(tape, scenes) {
  const { key, day, group, parts } = tape
  if (group === 'letter') {
    const chapter = chapters.find((c) => c.start === day)
    assert.equal(chapter.letter, key)
    const name = Object.entries({ south, middle, north }).find(([, list]) => list.includes(chapter))?.[0]
    assert(name)
    return [
      {
        source: 'src/story/' + name + '.ts#' + chapter.id + '.letter',
        slot: '来信',
        day,
        subject: chapter.title,
      },
    ]
  }
  if (group === 'duty') {
    const [, place, kind] = key.split(':')
    const path = 'content/duty/' + place + '.json',
      author = json(path)
    assert.equal(author[kind].script.join(''), parts.map((p) => p.text).join(''))
    return [{ source: path + '#' + kind + '.script', slot: '值班留言', day, subject: author.title }]
  }
  if (group === 'weekly') {
    const path = 'content/weekly/' + pad(Math.ceil(day / 7) * 7) + '.json',
      author = json(path)
    const question = author.items.find((q) => q.day === day && q.bank === '听力')
    assert.equal(question.material.join(''), parts.map((p) => p.text).join(''))
    return [{ source: path + '#D' + day + '.material', slot: '周测', day, subject: author.title }]
  }
  assert(scenes.has(key), '当前场景未关联到课件 ' + key)
  return scenes.get(key)
}

function questionDetails(q) {
  // Hash the context without exposing the answer key in the worksheet.
  return digest([q.type, q.prompt, q.material, q.answers])
}

function examIndex(manifest) {
  const schedule = examSchedule()
  const uses = new Map(),
    clocks = new Map(),
    paperText = []
  const add = (map, key, entry) => {
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(entry)
  }
  for (const [paper, spec] of Object.entries(schedule)) {
    const qs = paper === 'N1' ? parseExam('N1') : reservePaper(paper)
    const locations = trackPlacements(paper, spec, manifest)
    for (const [k, entries] of locations) for (const entry of entries) add(clocks, k, entry)
    for (const [index, slot] of spec.items.entries()) {
      const q = qs[slot.number - 1]
      assert.equal(q.id, paper + '-' + slot.number)
      const origin =
        paper === 'N1' ? 'content/tests/N1.txt' : 'content/reserve/' + paper + '/listening.txt'
      const info = {
        paper,
        question: q.id,
        source: origin + '#' + q.id,
        type: q.type,
        context: questionDetails(q),
      }
      const keys = recordingKeys(q)
      let at = 0
      function bind(text, component, tag, option = '', position = '') {
        const key = keys[at++]
        const other = key.replace('-101:line:', '-100:line:')
        if (other !== key) {
          assert.equal(manifest.clips[key].sha256, manifest.clips[other].sha256)
          clocks.set(key, clocks.get(other))
        }
        const ref = { ...info, component, source: info.source + '.' + tag, option, position }
        add(uses, key, { ...ref, text })
      }
      q.material.split('\n').forEach((line, i) => bind(line, '材料', 'line' + (i + 1)))
      if (q.type !== '即时应答') bind(q.prompt, '设问', 'prompt')
      q.answers.forEach((opt, i) => {
        const position = slot.order.indexOf(i) + 1
        if (spokenOptions(q)) bind(opt, '选项', 'choice' + (i + 1), i + 1, position)
        else
          paperText.push({
            ...info,
            text: opt,
            source: info.source + '.choice' + (i + 1),
            option: i + 1,
            position,
          })
      })
      assert.equal(at, keys.length)
      assert.equal(index + 72, slot.number)
    }
    for (const key of [spec.check, ...locations.keys()]) {
      if (uses.get(key)?.some((r) => r.paper === paper && r.component !== '说明')) continue
      const source = key.startsWith('n1-reserve-cue:')
        ? 'scripts/vertex-exams.ts#' + key
        : 'content/voice-cue.json'
      add(uses, key, {
        paper,
        question: key === spec.check ? paper + '-check' : '',
        component: '说明',
        type: '报号或说明',
        source,
      })
    }
  }
  return { uses, clocks, paperText }
}

const shortTypes = {
  課題: '任务理解',
  要点: '要点理解',
  概要: '概要理解',
  応答: '即时应答',
  統合: '综合理解',
}
function shortPaper(tape, printed) {
  const [, id, number] = tape.key.split(':')
  const packet = packets.find((p) => p.id === id)
  const q = packet.listening[Number(number)]
  const question = 'trial-' + id + '-' + (15 + Number(number))
  const info = {
    paper: packet.id,
    question,
    subject: packet.name,
    type: shortTypes[q.kind],
    source: 'content/trial/' + id + '.ts#listening[' + number + ']',
    context: digest([q.kind, q.ask, q.script, q.options]),
  }
  assert(info.type)
  const reply = q.kind === '応答'
  const parts = []
  const ask = () => parts.push({ ...info, text: q.ask, component: '设问', source: info.source + '.ask' })
  if (!reply) ask()
  for (const [i, [speaker, text]] of q.script.entries()) {
    parts.push({ ...info, text, speaker, component: '材料', source: info.source + '.script[' + i + ']' })
  }
  ask()
  for (const [i, text] of q.options.entries()) {
    const opt = { ...info, source: info.source + '.options[' + i + ']', option: i + 1, text }
    if (!reply) printed.push(opt)
    else {
      parts.push({
        ...info,
        component: '报号',
        text: ['いち。', 'に。', 'さん。', 'よん。'][i],
        position: i + 1,
      })
      parts.push({ ...opt, component: '选项', position: i + 1 })
    }
  }
  assert.deepEqual(
    parts.map((p) => p.text),
    tape.parts.map((p) => p.text),
    question + ' 的题库与录音稿不符',
  )
  return parts
}

// Source labels for the additional Aivis-only review positions. A line's
// spoken text is distinct from both the public lookup key and the worksheet ID.
const supplements = {
  slow: '慢速范读',
  shadow: '跟读范读',
  edition: '听力来稿',
  contrast: '中日同形词',
  examples: '词典例句',
  gloss: '补充词汇',
  kana: '假名与例句',
  kanji: '汉字',
  onyomi: '汉字音读',
  talk: '对话',
  teaching: '词头',
  travel: '支线与来信',
  departure: '定级留言',
  press: '小报',
  typecase: '汉字与例句',
  examN2: 'N2 听力',
  examN3: 'N3 听力',
  examN4: 'N4 听力',
  examN5: 'N5 听力',
}
function context(tape, scenes, lexicon, exam) {
  const { key, group } = tape
  if (group === 'trial') {
    const parts = shortPaper(tape, exam.paperText)
    return (index) => [parts[index]]
  }
  if (group === 'exam') {
    const uses = exam.uses.get(key)
    assert(uses?.length, '缺少出题位置 ' + key)
    for (const ref of uses) if (ref.text) assert.equal(ref.text, tape.parts.map((p) => p.text).join(''))
    return () => uses
  }
  if (group === 'accent') {
    return () => [
      { source: 'scripts/vertex-plan.ts#vocabularyLines', component: '高低音对照', type: '带助词的调型' },
    ]
  }
  if (group === 'word' || group === 'example') {
    const item = lexicon.get(key)
    assert(item?.lexicon === group, key)
    assert.equal(tape.parts[0].text, group === 'word' ? item.term : item.example)
    return () => [{ source: item.source, component: group === 'word' ? '词头' : '例句' }]
  }
  if (Object.hasOwn(supplements, group)) {
    const source =
      tape.base && scenes.has(tape.base)
        ? scenes.get(tape.base)[0].source
        : group === 'edition'
          ? 'content/edition/' + key.split(':')[1].split('-')[0] + '.ts#' + key
          : group === 'typecase'
            ? 'content/typecase/'
            : group === 'press'
              ? 'content/press/'
              : group === 'departure'
                ? 'src/departure/cards.ts'
                : group === 'travel' || tape.base
                  ? 'src/data/errands.ts'
                  : 'content/voice-' + group + '.json'
    return () => [{ source, component: supplements[group] }]
  }
  const contexts = sourceForScene(tape, scenes)
  return () => contexts.map(({ slot, ...rest }) => ({ ...rest, component: slot }))
}

function lexFields(item) {
  if (!item) return {}
  const { id, legacy, extra, source, ...fields } = item
  return { ...fields, wordSource: source }
}

export function versionRow(row) {
  const { version, ...body } = row
  return { ...body, version: digest(body) }
}

function annotate(row, item) {
  const tags = unique([
    ...riskLabels(row.text, item?.reading),
    ...(item?.extra ?? []),
    row.scope === 'accent' && '带助词的调型',
    row.component === '选项' && '选项顺序',
    row.component === '设问' && '提问意图',
    row.uses?.some((u) => u.question?.endsWith('-101')) && '共用材料或第二问',
    row.tracks?.length > 1 && '重复出现',
    row.part > 0 && '角色或语段衔接',
    row.text.length >= 90 && '长句',
  ])
  // Priority orders a work queue. No machine result counts as an approval.
  const priority =
    row.mode === 'text'
      ? '文字'
      : row.scope === 'accent' ||
          row.component === '设问' ||
          row.component === '选项' ||
          tags.some((t) =>
            ['调型依据冲突', '无调型资料', '数量或时点', '否定或限定', '同音词'].includes(t),
          )
        ? '优先'
        : '常规'
  return versionRow({ ...row, risks: tags, priority })
}

function tapeRows(tape, volume, authors) {
  const { manifest, index, pack } = volume
  const { key, group, day } = tape
  const clip = manifest.clips[key]
  const bind = context(tape, authors.scenes, authors.lexicon, authors.exam)
  const item = authors.lexicon.get(key)
  assert(clip && clip.group === group && clip.day === day, key)
  assert.equal(tape.parts.length, clip.parts.length, key)
  const [offset, bytes] = index[key]
  assert.equal(authors.hashRange(pack, index[key]), clip.sha256, '片段散列不一致 ' + key)
  const locations = authors.exam.clocks.get(key) ?? []
  const clipId = clipSignature(manifest, key)
  const rate = manifest.rate
  let cursor = group === 'trial' ? rate * 0.12 : rate * 0.035
  const rows = tape.parts.map((part, i) => {
    const cut = clip.parts[i]
    const intended = part.spoken ?? part.text
    assert.equal(cut.speaker, part.role, key)
    assert.equal(cut.script, sha256(part.text + '\n' + intended), '台词或读音未同步 ' + key)
    assert.equal(cut.pause, part.pause)
    assert(Number.isInteger(cut.samples) && cut.samples > 0)
    const start = cursor,
      end = start + cut.samples
    cursor = end + (cut.pause * rate) / 1000
    const uses = bind(i)
    const first = uses[0]
    const scope = ['word', 'example', 'accent', 'trial', 'exam'].includes(group) ? group : 'scene'
    const packId =
      item?.id && scope === group
        ? item.id
        : scope + ':' + (first.component === '说明' || scope === 'accent' ? code(key) : first.source)
    const tracks = locations.map((location) => ({
      ...location,
      startMs: rateMs(location.startSample + start, rate),
      endMs: rateMs(location.startSample + end, rate),
    }))
    const fields = {
      scope,
      volume: volume.name,
      level:
        ['trial', 'exam'].includes(scope) || group === 'edition'
          ? 'N1'
          : day
            ? region(day).level
            : group.startsWith('examN')
              ? group.slice(4)
              : '',
      day: ['trial', 'exam'].includes(scope) ? '' : day,
      group,
      mode: 'audio',
      component: first.component,
      type: first.type || first.component,
      subject: first.subject ?? '',
      paper: unique(uses.map((u) => u.paper)).join(' / '),
      question: unique([...uses.map((u) => u.question), ...tracks.map((t) => t.question)]).join(' / '),
      source: unique(uses.map((u) => u.source)).join(' / '),
      option: first.option ?? '',
      position: first.position ?? '',
      ...lexFields(item),
      ...(clip.accent
        ? {
            pitch: clip.accent.pattern,
            accentSource: pack.replace(/data\.pack$/, 'manifest.json#') + key + '.accent',
            pitchHz: clip.accent.medianHz,
          }
        : {}),
      id: packId + ':' + i,
      key,
      part: i,
      text: part.text,
      spoken: intended,
      role: part.role,
      voice: cut.voice ?? manifest.voices[part.role],
      take: cut.speed ? String(cut.speed) + '×' : cut.take,
      uses,
      tracks,
      sampleRate: rate,
      startSample: start,
      endSample: end,
      startMs: rateMs(start, rate),
      endMs: rateMs(end, rate),
      pauseMs: cut.pause,
      pack,
      offset,
      bytes,
      sha256: clip.sha256,
      scriptSha256: cut.script,
      clipSignature: clipId,
    }
    // Trial questions can start and end with the same prompt, but their
    // positions are independently reviewable. Use the tape ID for all parts.
    if (group === 'trial') fields.id = key + ':' + i
    if (Object.hasOwn(supplements, group)) fields.id = group + ':' + code(key) + ':' + i
    return annotate(fields, item)
  })
  const pad = ((group === 'trial' ? 25 : 65) * rate) / 1000
  assert(clip.samples >= cursor + pad - 1 && clip.samples <= cursor + pad + 96, key + ' 的片段时点异常')
  return rows
}

function legacyRow(key, item, hashRange) {
  const { pack, range, args, source } = item.legacy
  const [offset, bytes] = range
  const word = item.lexicon === 'word'
  const text = word ? item.term : item.example
  const component = word ? '词头' : '例句'
  return annotate(
    {
      ...lexFields(item),
      id: item.id + ':0',
      key,
      group: 'legacy',
      scope: item.lexicon,
      mode: 'audio',
      source: item.source,
      component,
      type: component,
      part: 0,
      role: 'legacy',
      voice: 'Open JTalk',
      text,
      spoken: args.text,
      pack,
      offset,
      bytes,
      sha256: hashRange(pack, range),
      scriptSha256: digest({ source, args, text }),
      voiceSource: source,
      startMs: 0,
      endMs: null,
    },
    item,
  )
}

// Only inventories actually materialized under public are eligible. In
// particular a future script order is neither a recording nor an approval.
function volumesForReview() {
  const result = []
  if (existsSync('public/aivis-voice')) {
    const { entries } = aivisInventory()
    const volumes = Map.groupBy([...entries.values()], (t) => t.volume)
    for (const [name, scripts] of volumes) {
      const root = 'public/aivis-voice/' + name + '/'
      const manifest = json(root + 'manifest.json'),
        index = json(root + 'index.json')
      const pack = root + 'data.pack'
      verifyVolume(scripts, manifest, index, readFileSync(pack))
      const tapes = scripts.map((t) => ({ ...t, group: t.kind }))
      result.push({ name, manifest, index, pack, tapes })
    }
    return result
  }
  function include(name, root, tapes) {
    const manifest = json(root + 'manifest.json')
    const index = json(root + 'index.json')
    const keys = tapes.map((t) => t.key).sort()
    assert.equal(manifest.rate, 24000)
    assert.deepEqual(keys, Object.keys(index).sort())
    assert.deepEqual(keys, Object.keys(manifest.clips).sort())
    result.push({ name, manifest, index, pack: root + 'data.pack', tapes })
  }
  include('baseline', vertex, [
    ...chapterLines(),
    ...trialLines().map((t) => ({ ...t, group: 'trial', day: 100 })),
    ...examLines(),
    ...vocabularyLines(),
  ])
  for (const plan of journey) {
    const root = 'public/vertex-journey/' + plan.id + '/'
    if (existsSync(root + 'manifest.json')) include(plan.id, root, plan.tapes)
  }
  return result
}

/** One canonical row per authored segment plus separate printed-only options.
 * Both course and scene uses of a shared example point to the same row. */
export function buildCatalog(hashRange = readDigest) {
  const volumes = volumesForReview()
  const manifest = (volumes.find((v) => v.name === 'exam') ?? volumes[0]).manifest
  const all = volumes.flatMap((v) => Object.keys(v.index))
  const selected = new Set(all)
  assert.equal(selected.size, all.length, '多个卷引用了同一录音键')
  const authors = { ...lessonIndex(selected), exam: examIndex(manifest), hashRange }
  const rows = volumes.flatMap((volume) => volume.tapes.flatMap((t) => tapeRows(t, volume, authors)))
  for (const [key, item] of authors.lexicon)
    if (item.day <= 35 && !selected.has(key)) rows.push(legacyRow(key, item, hashRange))
  for (const entry of authors.exam.paperText) {
    const { question, paper, option, position, source, text, type } = entry
    rows.push(
      annotate({
        id: question + ':text:' + option,
        scope: question.startsWith('trial-') ? 'trial' : 'exam',
        level: 'N1',
        mode: 'text',
        group: 'printed',
        question,
        paper,
        type,
        source,
        component: '纸面选项',
        option,
        position: position ?? '',
        text,
        uses: [entry],
        scriptSha256: sha256(text),
      }),
    )
  }
  const seen = new Set()
  for (const row of rows) {
    assert(!seen.has(row.id), '审听行号重复 ' + row.id)
    seen.add(row.id)
  }
  for (const type of ['word', 'example'])
    assert.equal(
      rows.filter((row) => row.lexicon === type).length,
      [...authors.lexicon.values()].filter((v) => v.lexicon === type).length,
    )
  return { manifest, rows, volumes }
}
