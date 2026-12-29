import { parseSyntax } from '../src/lib/syntax'
import { parseReadings, audioFor, questionFor, type MeaningCase } from '../src/lib/workshops'
import { readingGroups, rubyUnits, paragraphStarts } from '../src/lib/typesetting'
import fs from 'node:fs'
import { readSources } from './parse'
import { kana, kanaByGlyph, listeningPairs } from '../src/data/kana'
import {
  bossDays,
  bossPaper,
  routes,
  region,
  wordId,
  useLibrary,
  type Course,
  type Question,
  type Library,
  type Word,
} from '../src/lib/course'
import { matchSegment, segments, useRuby, useDictionary, type Segment } from '../src/lib/japanese'
import { grade } from '../src/lib/exam'
import { hasGrammar, correctOutput } from '../src/lib/correction'
import { errands } from '../src/data/errands'
import listeningEdition from '../src/data/n1-timeline.json'
import { toKatakana } from 'wanakana'
import { isDeepStrictEqual } from 'node:util'

const { courses, papers, weekly } = readSources()
const messages: string[] = []
const test = (value: unknown, s: string) => {
  if (!value) messages.push(s)
}
function distinct(a: string[], type: string) {
  const seen = new Set<string>()
  for (const t of a) {
    const v = t.replace(/[\p{P}\p{S}\s0-9０-９]/gu, '')
    test(!seen.has(v), type + ' 重复 ' + t.slice(0, 50))
    seen.add(v)
  }
  return seen.size
}
function grams(s: string, n: number) {
  const base = s.normalize('NFKC').replace(/[\p{P}\p{S}\s0-9]/gu, '')
  return new Set(Array.from({ length: Math.max(1, base.length - n + 1) }, (_, i) => base.slice(i, i + n)))
}
function similarity(a: Set<string>, b: Set<string>) {
  let overlap = 0
  const [x, y] = a.size < b.size ? [a, b] : [b, a]
  for (const t of x) if (y.has(t)) overlap++
  return (2 * overlap) / (a.size + b.size)
}
function similarityCheck(type: string, sets: Set<string>[], limit: number) {
  let max = 0,
    pair = ''
  for (let i = 0; i < sets.length; i++)
    for (let j = i + 1; j < sets.length; j++) {
      const value = similarity(sets[i], sets[j])
      if (value > max) {
        max = value
        pair = courses[i].day + '/' + courses[j].day
      }
      test(value < limit, `${type} 过度相似 D${courses[i].day} D${courses[j].day} ${value.toFixed(3)}`)
    }
  return { peak: +max.toFixed(3), pair, limit }
}
const base =
  'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔっ'
const halves = [
  ...base,
  ...[...'きしちにひみりぎじびぴぢ'].flatMap((x) => [...'ゃゅょ'].map((y) => x + y)),
]
const expected = new Set([...halves, ...halves.map((s) => toKatakana(s)), 'ー'])
const got = new Set(kana.map((c) => c.glyph))
for (const key of expected) test(got.has(key), '遗漏 ' + key)
test(expected.size === got.size && got.size === kana.length, '图鉴集合不相等')
for (const c of kana) {
  test(
    c.tip.length >= 8 &&
      c.mouth.length >= 12 &&
      c.source.length >= 5 &&
      !!c.near &&
      c.near !== c.glyph &&
      !!c.use &&
      got.has(c.pair),
    c.glyph + ' 字源/记忆/发音/对照缺失',
  )
  test(
    c.strokes.length === c.glyph.length &&
      c.strokes.every((cell) => cell.length > 0 && cell.every((d) => /^M\d/.test(d) && d.length > 9)),
    '笔顺 ' + c.glyph,
  )
  test(kanaByGlyph.get(c.near)?.romaji !== c.romaji, c.glyph + ' 的对照字与题干罗马音相同')
}
const voices = new Set<string>()
let totalBytes = 0
for (const f of fs.readdirSync('src/data').filter((f) => /^voice-.*\.json$/.test(f))) {
  const index = JSON.parse(fs.readFileSync('src/data/' + f, 'utf8'))
  const pack = fs.readFileSync('public/voice/' + f.slice(6, -5) + '.pack')
  totalBytes += pack.length
  let end = 0
  for (const [key, [start, size]] of Object.entries(index) as [string, [number, number]][]) {
    test(
      start === end &&
        size > 650 &&
        start + size <= pack.length &&
        (pack[start] === 255 || pack.toString('ascii', start, start + 3) === 'ID3'),
      '无效 MP3 ' + key.slice(0, 30),
    )
    end = start + size
    voices.add(key)
  }
  test(end === pack.length, '媒体索引长度 ' + f)
}
function voice(t: string, label: string) {
  test(voices.has(t), label + ' 缺语音 ' + t.slice(0, 20))
}
for (const c of kana) {
  voice(c.sound, c.glyph)
  voice(c.use.split('｜')[0], c.glyph)
}
for (const [a, b] of listeningPairs) {
  voice(a, a)
  voice(b, b)
}
const src = JSON.parse(fs.readFileSync('public/library.json', 'utf8')) as Library
const furigana: Record<string, string[][]> = JSON.parse(fs.readFileSync('public/furigana.json', 'utf8'))
const data = src.courses
const support: Word[] = JSON.parse(fs.readFileSync('public/glossary.json', 'utf8'))
useLibrary(src)
useRuby(furigana as Record<string, Segment[]>)
useDictionary([], support)
let references = 0
for (const w of support) {
  test(
    !!w.term && !!w.pos && !!w.zh && !!w.example && /^[ぁ-ゖー]+$/.test(w.reading),
    '语境词条字段 ' + w.term,
  )
  voice(wordId(w), '语境词条')
}
for (const s of ['雨が', '飴が', '箸が', '橋が', '端が']) voice(s, '同音调型')
test(errands.length === routes.length, '各区需要一项支线')
for (const e of errands) {
  voice(e.text, '支线对话')
  voice(e.reply, '支线口语')
  test(
    e.text.length > 35 && e.why.length > 26 && new Set(e.choices).size === 3 && !!e.task,
    '支线密度与选项 ' + e.title,
  )
}
for (const d of data)
  for (const t of [d.japanese, ...d.listen.map((l) => l.jp), d.grammar.example, d.speak[1]]) {
    for (const part of segments(t)) {
      if (!/[一-龯々ぁ-んァ-ヺ]/.test(part[0])) continue
      references++
      const entry = matchSegment(part, d)
      test(!!entry?.zh, '课内点击无释义 D' + d.day + ' ' + part.join('/'))
    }
  }
const min = [
  [10, 40, 24, 2, 18, 3],
  [10, 80, 45, 2, 45, 3],
  [12, 135, 80, 4, 75, 4],
  [12, 220, 115, 4, 115, 5],
  [14, 350, 145, 4, 160, 6],
]
const wordList = data.flatMap((d) => d.words)
test(
  isDeepStrictEqual(
    { ...src, courses: data.map((d) => ({ ...d, words: d.words.map(({ accent, ...w }) => w) })) },
    { courses, papers },
  ),
  '发布数据与作者源文件不同，请重新编译',
)
test(
  courses.length === 100 && data.length === 100 && data.every((d, i) => d.day === i + 1),
  '百日连续性（缺课或重复）',
)
const counts: Record<string, number> = {}
const similarityStats: Record<string, unknown> = {}
function field(name: string, value: (c: Course) => string) {
  const all = data.map(value)
  counts[name] = distinct(all, name)
  similarityStats[name] = similarityCheck(
    name,
    all.map((t) => grams(t, 4)),
    0.62,
  )
}
field('标题', (c) => c.title)
field('语法', (c) => c.grammar.name)
field('阅读', (c) => c.japanese)
field('听力', (c) => c.listen.map((t) => t.jp).join(''))
field('写作', (c) => c.essay[0])
field('范文', (c) => c.essay[2])
field('翻译', (c) => c.translation[1])
field('口语', (c) => c.speak[0])
field('语用', (c) => c.culture[1])
counts.词汇表 = distinct(
  data.map((d) =>
    d.words
      .map((w) => w.term)
      .sort()
      .join('/'),
  ),
  '词汇表',
)
similarityStats.词汇表 = similarityCheck(
  '词汇表',
  data.map((d) => new Set(d.words.map((w) => w.term))),
  0.45,
)
distinct(
  data.flatMap((d) => d.quiz.map((q) => q.prompt)),
  '小测题',
)
distinct(
  data.flatMap((d) => d.criteria.contrast.slice(0, 2)),
  '辨析句',
)
function assessQuestions(qs: Question[], label: string) {
  for (const q of qs) {
    test(
      q.why.length >= 24 &&
        q.answers.length >= 3 &&
        q.answers.length <= 4 &&
        new Set(q.answers).size === q.answers.length &&
        !!q.prompt &&
        q.answers.every((a) => a.trim()),
      label + ' 题项或解释 ' + q.id,
    )
    if (q.bank === '阅读') test(q.material.length >= 20, label + ' 无读解文本 ' + q.id)
    if (q.bank === '听力') {
      test(!!q.material, label + ' 无听力文本 ' + q.id)
      q.material.split('\n').forEach((s) => voice(s, label))
      if (!q.day && q.type !== '即时应答') voice(q.prompt, label)
      if (!q.day && ['即时应答', '概要理解', '发话表达'].includes(q.type))
        q.answers.forEach((a) => voice(a, label))
    }
  }
}
for (const [i, d] of data.entries()) {
  const lab = 'D' + d.day + ' '
  const [words, read, listen, turns, essay, parts] = min[routes.findIndex((r) => r === region(d.day))]
  const gr = d.grammar
  const {
    contrast: [example, near, explanation],
    speech,
    writing,
  } = d.criteria
  test(
    explanation.length >= 25 && hasGrammar(d, example) && !hasGrammar(d, near),
    lab + '辨析目标或反例不匹配',
  )
  test(
    example !== gr.example && near !== gr.example && example !== d.translation[1],
    lab + '辨析沿用示例',
  )
  for (const [type, value, points] of [
    ['复述', d.speak[1], speech],
    ['作文', d.essay[2], writing],
  ] as const) {
    const evaluated = correctOutput(d, type, value)
    test(
      points.length === 3 &&
        new Set(points.map((p) => p.title)).size === 3 &&
        points.every((p) => p.title.length >= 3 && p.signals.every((s) => s.trim().length > 0)),
      lab + type + '三个信息点缺失',
    )
    test(
      evaluated.evidence.every((x) => x.match) && evaluated.passed,
      lab + type + '示范作答或任务线索匹配失败',
    )
  }
  test(
    d.goal.length >= 14 &&
      d.warm.length >= 8 &&
      d.recall.length >= 15 &&
      d.kanji[1].length >= 18 &&
      d.culture[1].length >= 22,
    lab + '目标、热身、文化或汉字说明过短',
  )
  test(
    d.words.length >= words && new Set(d.words.map((w) => w.term)).size === d.words.length,
    lab + '新词不足或重复',
  )
  test(
    gr.connect.length >= 8 && gr.meaning.length >= 18 && gr.contrast.length >= 20 && gr.zh.length >= 3,
    lab + '语法说明密度',
  )
  test(
    gr.keys.every((k) => !!k.trim()) &&
      [gr.example, d.translation[1]].every((t) => gr.keys.some((key) => t.includes(key))),
    lab + '限定语法未命中',
  )
  test(d.japanese.length >= (i ? read : 30) && d.zh.length >= read * 0.35, lab + '阅读过短')
  const chunks = d.parts.filter((x) => x.tag !== '省略')
  const sentence = chunks.map((p) => p.text).join('')
  test(
    d.japanese.includes(sentence) &&
      chunks.length >= parts &&
      chunks.some((c) => ['主干', '谓语'].includes(c.tag)) &&
      d.parts.every((p) => p.note.length >= 8) &&
      (d.day < 86 || sentence.length >= 65),
    lab + '拆句拼接、主干或深度',
  )
  test(d.listen.length >= turns && d.listen.map((l) => l.jp).join('').length >= listen, lab + '听力密度')
  test(
    d.speak[0].length >= 14 &&
      d.translation[2].length >= 15 &&
      d.essay[0].length >= 14 &&
      d.essay[1].length >= 15 &&
      d.essay[2].length >= essay,
    lab + '输出任务密度',
  )
  for (const w of d.words) {
    const mora = w.reading.replace(/[ゃゅょぁぃぅぇぉゎ]/g, '').length
    test(
      /^[ぁ-ゖー]+$/.test(w.reading) &&
        w.example.length >= 5 &&
        w.pos.length > 0 &&
        (w.accent == null || (Number.isInteger(w.accent) && w.accent >= 0 && w.accent <= mora)),
      lab + '词条 ' + w.term,
    )
    voice(wordId(w), lab)
  }
  for (const t of [
    d.japanese,
    d.grammar.example,
    ...d.listen.map((l) => l.jp),
    d.speak[1],
    d.translation[1],
    d.essay[2],
    ...d.words.map((w) => w.example),
  ]) {
    test(
      furigana[t]?.map((k) => k[0]).join('') === t &&
        furigana[t].every((k) => !/[一-龯々]/.test(k[0]) || /^[ぁ-ゖー]+$/.test(k[1])),
      lab + '注音覆盖 ' + t.slice(0, 25),
    )
    voice(t, lab)
  }
  assessQuestions(d.quiz, lab)
}
const material = JSON.stringify(data)
for (const term of ['手紙', '音读', '自他', '授受', '敬语', '助词'])
  test(material.includes(term), '中文迁移覆盖 ' + term)
test(
  !/TODO|敬请期待|其余.{0,3}同理|占位符|Lorem ipsum|Mock 数据/i.test(material + JSON.stringify(papers)),
  '占位内容',
)
const paperCount: Record<string, number> = {}
for (const r of routes) {
  const qs = papers[r.level] ?? []
  paperCount[r.level] = qs.length
  test(qs.length >= (r.level === 'N1' ? 101 : ['N2', 'N3'].includes(r.level) ? 55 : 45), r.level + '题数')
  if (!qs.length) continue
  assessQuestions(qs, r.level)
  test(new Set(qs.map((q) => q.bank)).size === 4, r.level + '分项')
  test(new Set(qs.map((q) => q.material + '|' + q.prompt)).size === qs.length, r.level + '重复题')
  const all = grade(
      r.level,
      qs,
      qs.map(() => 0),
    ),
    none = grade(
      r.level,
      qs,
      qs.map(() => 1),
    )
  test(
    all.score === 180 && all.passed && none.score === 0 && !none.passed && all.min === r.pass,
    r.level + '评分',
  )
  test(
    !grade(
      r.level,
      qs,
      qs.map((q) => (q.bank === '听力' ? 1 : 0)),
    ).passed,
    r.level + '听解分项拦截',
  )
  if (r.level === 'N1') {
    const sections = [6, 7, 6, 6, 10, 5, 5, 4, 9, 4, 3, 4, 2, 5, 6, 5, 11, 3]
    test(
      isDeepStrictEqual(
        [...new Set(qs.map((q) => q.bank + q.type))].map(
          (t) => qs.filter((q) => q.bank + q.type === t).length,
        ),
        sections,
      ),
      'N1 分布或题型',
    )
    test(
      qs.some((q) => q.type === '论点理解' && q.material.length > 950) &&
        qs.some((q) => q.type === '综合理解' && q.bank === '阅读' && q.material.includes('Ｂ')),
      'N1 长文与双文',
    )
    const density: Record<string, number> = {
      短篇理解: 180,
      中篇理解: 450,
      长篇理解: 900,
      综合理解: 540,
      论点理解: 900,
      信息检索: 630,
    }
    for (const q of qs.filter((t) => t.bank === '阅读'))
      test(q.material.replace(/\s/g, '').length >= density[q.type], q.id + ' 分级篇幅不足')
    test(
      listeningEdition.total === 55 * 60 &&
        listeningEdition.items.length === 30 &&
        listeningEdition.spoken >= 1800 &&
        fs.statSync('public/voice/n1-listening.mp3').size > 1000000,
      '连续听解结构',
    )
    voice(listeningEdition.check, '试听')
  }
}
let bosses = 0
if (courses.length === 100)
  for (const n of bossDays) {
    const id = 'boss' + n
    const qs = weekly[id].questions
    const original = bossPaper(n, data)
    test(
      qs.every((q, i) =>
        i % 2 ? q.id === original[i].id : q.id !== original[i].id && q.prompt !== original[i].prompt,
      ),
      id + ' 复用日课题干',
    )
    test(
      qs.length === 14 &&
        new Set(qs.map((q) => q.day)).size === 7 &&
        grade(
          id,
          qs,
          qs.map(() => 0),
        ).score === 100 &&
        grade(
          id,
          qs,
          qs.map(() => -1),
        ).score === 0,
      '首领战 ' + n,
    )
    bosses++
  }
const syntax = parseSyntax(fs.readFileSync('content/syntax.txt', 'utf8'), data)
const starter = JSON.parse(fs.readFileSync('content/intro-ruby.json', 'utf8')) as Record<
  string,
  Segment[]
>[]
const changes = JSON.parse(fs.readFileSync('content/contrast.json', 'utf8')) as MeaningCase[]
const contrastRuby = JSON.parse(fs.readFileSync('content/contrast-ruby.json', 'utf8')) as Record<
  string,
  Segment[]
>
const sound = parseReadings(fs.readFileSync('content/sound-laws.txt', 'utf8'))
const extraSamples = JSON.parse(fs.readFileSync('content/dictionary-ruby.json', 'utf8')) as Record<
  string,
  Segment[]
>
const paragraphPlan = JSON.parse(fs.readFileSync('content/paragraphs.json', 'utf8')) as Record<
  string,
  number[]
>
const leadWords = JSON.parse(fs.readFileSync('public/dictionary.json', 'utf8')).slice(0, 3000) as [
  string,
  string,
  string,
  string,
  string,
  number,
][]
test(leadWords.length === 3000 && new Set(leadWords.map((w) => w[0])).size === 3000, '高频词表缺词')
test(new Set(leadWords.map((w) => w[4])).size === 3000, '高频例句重复')
for (const [term, reading, meaning, category, example, accent] of leadWords) {
  test(
    !!reading &&
      !!meaning &&
      !!category &&
      !!example &&
      Number.isInteger(accent) &&
      accent >= 0 &&
      accent <= reading.replace(/[ゃゅょぁぃぅぇぉゎ]/g, '').length,
    '高频音调与例句 ' + term,
  )
  voice(term + '・' + reading, '高频词 ' + term)
  voice(example, '高频例句 ' + term)
  test(!!(extraSamples[example] || furigana[example]), '高频词典例句注音缺失 ' + term)
}
test(starter.length === 15, '初级课短语注音覆盖')
for (const d of data) {
  const body = d.parts
    .filter((c) => c.tag !== '省略')
    .map((c) => c.text)
    .join('')
  const tree = syntax.get(d.day)!
  if (d.day >= 36) {
    const breaks = paragraphPlan[d.day],
      starts = paragraphStarts(d.japanese, breaks)
    const offsets = new Set<number>()
    let sum = 0
    for (const token of readingGroups(furigana[d.japanese] as Segment[])) {
      offsets.add(sum)
      sum += token[0].length
    }
    test(
      breaks?.length === starts.size && [...starts].every((point) => offsets.has(point)),
      '分段切断词形 ' + d.day,
    )
  }
  test(d.japanese.includes(body) && tree.depth[tree.predicate] === 0, '长句未对齐 ' + d.day)
  if (d.day === 95)
    test(tree.depth.flatMap((n, i) => (n === 0 ? [i] : [])).join(',') === '9,12', '第95课外层骨架错误')
  if (d.day <= 15) {
    const extra = starter[d.day - 1]
    const samples = [
      ...d.words.map((w) => w.term),
      ...d.words.map((w) => w.example),
      ...d.listen.map((s) => s.jp),
      ...d.criteria.contrast.slice(0, 2),
      d.japanese,
      d.translation[1],
      d.speak[1],
      d.essay[2],
      d.grammar.example,
    ]
    for (const sentence of samples.filter((t) => /[一-龯々]/.test(t))) {
      const parts = extra[sentence] || furigana[sentence]
      test(
        !!parts && parts.every((p) => !/[一-龯々]/.test(p[0]) || !!p[1]),
        '入门课日语缺注音 ' + d.day + ' ' + sentence,
      )
    }
  }
}
const rubies = {
  ...extraSamples,
  ...furigana,
  ...Object.assign({}, ...starter),
  ...contrastRuby,
} as Record<string, Segment[]>
for (const [sentence, parts] of Object.entries(rubies)) {
  const grouped = readingGroups(parts)
  test(grouped.map((t) => t[0]).join('') === sentence, '点词未还原 ' + sentence)
  for (const [term, reading] of grouped) {
    if (!reading || !/[一-龯々]/.test(term)) continue
    const units = rubyUnits(term, reading)
    test(
      units.map((u) => u.base).join('') === term &&
        units.map((u) => u.reading || u.base).join('') === reading,
      '注音与词形不一致 ' + term + ' ' + reading,
    )
  }
}
test(
  changes.length >= 120 && new Set(changes.map((w) => w.term)).size === changes.length,
  '日中对照词面缺失或重复',
)
test(new Set(changes.map((w) => w.example)).size === changes.length, '日中对照例句重复')
for (const name of '手紙 勉強 大丈夫 愛人 汽車 娘 湯 床 切手 新聞 得意'.split(' '))
  test(
    changes.some((w) => w.term === name),
    '必备同形词缺失 ' + name,
  )
for (const base of changes) {
  const w = { ...base, kind: 'meaning' as const }
  test(
    w.zh !== w.trap &&
      w.explain.length >= 20 &&
      w.translation.length >= 6 &&
      w.example.includes(w.term) &&
      !!contrastRuby[w.example],
    '语境或辨析缺失 ' + w.term,
  )
  voice(audioFor(w), '日中对照')
  voice(w.example, '日中例句')
}
for (const rule of sound.rules)
  test(sound.items.filter((w) => w.group === rule.id).length >= 6, '字族缺少有效练习 ' + rule.title)
for (const w of sound.items) {
  const quiz = questionFor(w)
  test(new Set(quiz.choices).size === 3 && quiz.choices.includes(w.reading), '读音选项无效 ' + w.term)
  voice(audioFor(w), '音读练习')
}
const summary = {
  teachingDictionary: {
    terms: leadWords.length,
    examples: leadWords.filter((w) => w[4]).length,
    recordedExamples: leadWords.filter((w) => voices.has(w[4])).length,
    checkedPitch: leadWords.filter((w) => Number.isInteger(w[5])).length,
    recordings: leadWords.filter((w) => voices.has(w[0] + '・' + w[1])).length,
  },
  workshops: {
    sound: { groups: sound.rules.length, cases: sound.items.length },
    contrast: { groups: new Set(changes.map((w) => w.group)).size, cases: changes.length },
  },
  syntaxPlans: syntax.size,
  starterRuby: starter.reduce((n, row) => n + Object.keys(row).length, 0),
  status: messages.length ? 'FAIL' : 'PASS',
  kana: kana.length,
  kanaGroups: Object.fromEntries(
    [...new Set(kana.map((c) => c.group))].map((g) => [g, kana.filter((c) => c.group === g).length]),
  ),
  days: data.length,
  glosses: support.length,
  contextTokens: references,
  unique: counts,
  similarity: similarityStats,
  levels: Object.fromEntries(
    routes.map((r) => [r.level, data.filter((c) => region(c.day) === r).length]),
  ),
  vocabulary: wordList.length,
  distinctWords: new Set(wordList.map(wordId)).size,
  accented: wordList.filter((w) => w.accent != null).length,
  supplemental: JSON.parse(fs.readFileSync('public/dictionary.json', 'utf8')).length,
  kanji: new Set(data.map((c) => c.kanji[0])).size,
  grammar: data.length,
  contrastSentences: data.length * 2,
  taskCriteria: data.flatMap((d) => [...d.criteria.speech, ...d.criteria.writing]).length,
  reading: data.length,
  clauses: data.flatMap((d) => d.parts).length,
  listening: data.length,
  lines: data.flatMap((d) => d.listen).length,
  speaking: data.length,
  writing: { sentence: data.length, translation: data.length, essay: data.length },
  quiz: data.flatMap((c) => c.quiz).length,
  bosses,
  sideStories: errands.length,
  exams: paperCount,
  examItems: Object.values(papers).flat().length,
  voices: voices.size,
  bytes: totalBytes,
  n1TrackSeconds: listeningEdition.total,
  n1ClipSeconds: listeningEdition.spoken,
  issues: messages.length,
}
console.log(JSON.stringify(summary, null, 2))
if (messages.length) {
  console.error(
    messages
      .filter((m) => !m.includes('缺语音'))
      .slice(0, 120)
      .join('\n'),
  )
  console.error(
    messages
      .filter((m) => m.includes('缺语音'))
      .slice(0, 10)
      .join('\n'),
  )
  process.exitCode = 1
}
if (process.argv.includes('--report')) fs.mkdirSync('docs/rework', { recursive: true })
if (process.argv.includes('--report'))
  fs.writeFileSync(
    'docs/rework/content.json',
    JSON.stringify({ ...summary, issues: messages }, null, 2) + '\n',
  )
