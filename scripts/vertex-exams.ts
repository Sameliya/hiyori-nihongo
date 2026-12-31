// Authoring-only. The lesson player and the timed track address the same
// clips. No user state, speech API, decoder, or device access is needed here.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fullPapers, recordingKeys } from '../src/lib/editions'
import { shuffle } from '../src/lib/exam'
import { spokenOptions, type Question } from '../src/lib/course'
import { parseExam } from './parse'
import { reservePaper } from './reserve'
import type { Role, Tape } from './vertex-plan'

type Edition = (typeof fullPapers)[number]
type Speaker = Exclude<Role, 'reporter'>
type Cast = readonly [Speaker] | readonly [Speaker, Speaker]
type Phase = { audio: string } | { fixed: number } | { reading: number } | { response: number }
type Item = { number: number; type: string; order: number[]; parts: Phase[] }
type Schedule = { orderSeed: number; check: string; items: Item[]; closing: { audio: string } }

// Roles are voice colours, not appearances by the story characters.
// Inset talks retain a single narrator. In replies, the listener voices all
// three alternatives. The two linked questions refer to the same exchange.
const casts: Record<Edition, Record<number, Cast>> = {
  N1: {
    72: ['guide', 'tanaka'], // production assistant, stage coordinator (僕)
    73: ['rin', 'chiyo'], // student, research supervisor
    74: ['guide', 'clerk'], // subscription desk, customer moving home
    75: ['young', 'tanaka'], // installer, exhibit supervisor (僕)
    76: ['clerk', 'chiyo'], // printing contact, shopping district organiser
    77: ['guide', 'elder'], // interviewer, director
    78: ['clerk', 'chiyo'], // interviewer, restaurant owner
    79: ['young', 'clerk'], // colleagues discussing a product name
    80: ['guide', 'elder'], // interviewer, painter
    81: ['young', 'tanaka'], // trainee, training organiser (僕)
    82: ['clerk', 'guide'], // interviewer, writer
    83: ['guide'], // architectural photographer
    84: ['tanaka'], // lecturer quoting a student
    85: ['chiyo'], // growers' market manager
    86: ['young'], // translator
    87: ['elder'], // resident discussing street trees
    88: ['young', 'tanaka'], // employee, department head
    89: ['elder', 'guide'], // customer, salesperson
    90: ['rin', 'young'],
    91: ['guide', 'clerk'], // receptionist, visitor
    92: ['young', 'rin'],
    93: ['tanaka', 'young'], // supervisor, junior
    94: ['chiyo', 'clerk'],
    95: ['rin', 'young'],
    96: ['guide', 'clerk'],
    97: ['young', 'rin'],
    98: ['elder', 'guide'], // senior, colleague asked to approach someone
    99: ['tanaka', 'guide'], // festival committee, parking lead
    100: ['clerk', 'guide'], // after a separate announcement: baker (僕), jam maker
  },
  N1B: {
    72: ['young', 'elder'], // magazine assistant, editor-in-chief
    73: ['tanaka', 'guide'], // master of ceremonies, venue coordinator
    74: ['clerk', 'tanaka'], // props assistant, director
    75: ['young', 'chiyo'], // resident, neighbourhood coordinator
    76: ['clerk', 'chiyo'], // staff member, shop owner (お電話するわ)
    77: ['guide', 'clerk'], // bookseller, publisher
    78: ['young', 'tanaka'], // interviewer, organiser (僕ら)
    79: ['clerk', 'chiyo'], // visitor, tea merchant
    80: ['clerk', 'guide'], // audience member, actress
    81: ['young', 'elder'], // resident, community newsletter publicist
    82: ['young', 'tanaka'], // junior, senior (僕)
    83: ['guide'], // sign painter
    84: ['chiyo'], // event organiser
    85: ['young'], // indexer
    86: ['clerk'], // baker (僕)
    87: ['elder'], // sound designer (僕)
    88: ['tanaka', 'guide'],
    89: ['young', 'rin'],
    90: ['guide', 'clerk'],
    91: ['elder', 'young'],
    92: ['chiyo', 'clerk'],
    93: ['rin', 'guide'],
    94: ['young', 'clerk'],
    95: ['clerk', 'chiyo'],
    96: ['rin', 'young'],
    97: ['tanaka', 'guide'],
    98: ['guide', 'clerk'],
    99: ['tanaka', 'young'], // theatre organiser, site scout
    100: ['guide', 'elder'], // cafe owner, watchmaker
  },
  N1C: {
    72: ['rin', 'chiyo'], // morning shift, gardener (私から苗屋さんに聞くわ)
    73: ['young', 'tanaka'], // fieldworker, senior
    74: ['guide', 'clerk'], // traveller, inn receptionist
    75: ['rin', 'guide'], // team treasurer (会計の僕), captain
    76: ['young', 'tanaka'], // machinist, supervisor
    77: ['clerk', 'guide'], // interviewer, coach
    78: ['young', 'rin'], // friends discussing the internship
    79: ['rin', 'chiyo'], // grandchild, grandmother
    80: ['clerk', 'guide'], // colleagues comparing shifts
    81: ['young', 'clerk'], // interviewer, cycle rental desk
    82: ['guide', 'elder'], // interviewer, factory director
    83: ['tanaka'], // internship coordinator
    84: ['guide'], // clothing exchange organiser
    85: ['clerk'], // retired swimmer
    86: ['chiyo'], // walking group editor
    87: ['young'], // traveller
    88: ['young', 'rin'],
    89: ['elder', 'guide'],
    90: ['young', 'clerk'],
    91: ['clerk', 'young'],
    92: ['chiyo', 'clerk'],
    93: ['rin', 'guide'],
    94: ['tanaka', 'chiyo'],
    95: ['elder', 'young'],
    96: ['young', 'rin'],
    97: ['guide', 'tanaka'],
    98: ['chiyo', 'rin'],
    99: ['guide', 'tanaka'], // factory representative, volleyball coach
    100: ['rin', 'guide'], // younger brother Yuu (僕), older sister
  },
}

// Sentence counts at natural changes in the argument. Avoid dividing a
// sentence, losing its punctuation, or giving the next clip a different role.
// A100 opens with four courses. Each course keeps its own time and conditions.
const cuts: Record<string, number[]> = {
  'N1-83:line:0': [4, 8],
  'N1-84:line:0': [3, 8],
  'N1-85:line:0': [4, 8],
  'N1-86:line:0': [3, 7],
  'N1-87:line:0': [4, 7],
  'N1-100:line:0': [3, 8, 13, 16],
  'N1B-78:line:5': [3],
  'N1B-83:line:0': [5, 8],
  'N1B-84:line:0': [4, 9],
  'N1B-85:line:0': [6, 9],
  'N1B-86:line:0': [3, 6],
  'N1B-87:line:0': [3, 7],
  'N1C-83:line:0': [3, 7],
  'N1C-84:line:0': [4, 7],
  'N1C-85:line:0': [5, 10],
  'N1C-86:line:0': [2, 5, 7],
  'N1C-87:line:0': [4, 7],
}

// Retain the checked item-specific pronunciations from the reserve script.
// Only speech synthesis sees these spellings. Questions still use the original.
const pronunciation: Record<string, Record<string, string>> = {
  'N1B-73:line:3': { 札を: 'ふだを' },
  'N1B-73:line:8': { 札を: 'ふだを' },
  'N1B-74:line:0': { 二幕: 'にまく' },
  'N1B-75:line:1': { 古本市: 'ふるほんいち' },
  'N1B-76:line:1': { 分と: 'ぶんと' },
  'N1B-76:line:7': { 取り置きの分: '取り置きのぶん' },
  'N1B-77:line:3': { 足跡の主: '足跡のぬし' },
  'N1B-78:line:0': { 陶器市: '陶器いち' },
  'N1B-78:prompt': { 陶器市: '陶器いち' },
  'N1B-79:line:0': { 札の: 'ふだの' },
  'N1B-81:line:3': { 店が開いてる: '店があいてる' },
  'N1B-82:line:1': { 口を挟もう: '口をはさもう' },
  'N1B-82:line:7': { 一呼吸: 'ひと呼吸' },
  'N1B-83:line:0': {
    一目で何の店: 'ひとめでなんのみせ',
    絵を描いた: '絵をかいた',
    描き足して: 'かき足して',
  },
  'N1B-83:prompt': { 看板を描いた: '看板をかいた' },
  'N1B-84:line:0': { 五分: 'ごふん' },
  'N1B-87:line:0': { 録って: 'とって', 録った: 'とった' },
  'N1B-90:choice:2': { 間を空け: 'あいだを空け' },
  'N1B-94:line:0': { 描ける: 'かける' },
  'N1B-94:choice:2': { 描くんだ: 'かくんだ' },
  'N1B-98:choice:2': { 全冊刷り直せ: '全冊、刷り直せ' },
  'N1B-99:line:8': { いっぺん外へ: 'いっぺんそとへ' },
  'N1B-99:line:9': { 行き来: 'ゆきき' },
  'N1B-99:line:10': { 何とか: 'なんとか' },
  'N1B-100:line:2': { 広いったって: 'ひろいったって' },
  'N1C-72:line:4': { 増えた分: '増えたぶん' },
  'N1C-74:line:1': { 札に: 'ふだに' },
  'N1C-74:line:2': { 札なら: 'ふだなら' },
  'N1C-74:line:4': { 札に: 'ふだに' },
  'N1C-74:line:7': { お手数: 'おてすう', 札の: 'ふだの' },
  'N1C-76:line:0': { 回そう: 'まわそう' },
  'N1C-79:line:3': { 台の上: 'だいの上' },
  'N1C-80:prompt': { 同じ組: '同じくみ' },
  'N1C-81:line:0': { 何分って: 'なんぷんって' },
  'N1C-82:line:0': { 同じ人: '同じひと' },
  'N1C-86:line:0': { 一行で: 'イチギョーで' },
  'N1C-98:choice:2': { 何でも: 'なんでも' },
  'N1C-99:line:6': { 同じ人: '同じひと' },
  ...Object.fromEntries([3, 5, 8, 9, 10, 11, 12].map((i) => ['N1C-100:line:' + i, { 市場: 'いちば' }])),
  'N1C-100:line:13': { 手が空く: '手があく' },
}
const reserveCues: Record<string, string> = {
  start:
    'これから、ひよりにほんごの聴解練習を始めます。音声は一度しか流れません。答えは画面で一つずつ選んでください。',
  任务理解:
    '問題いち。まず、質問を聞いてください。そのあと、会話を聞いて、誰が、次に何をするか、選んでください。',
  要点理解:
    '問題に。最初に質問を聞いて、選択肢に目を通してください。そのあと、会話を聞いて、答えを一つ選んでください。',
  概要理解:
    '問題さん。まず、話を聞いてください。それから、質問と四つの選択肢を聞いて、答えを一つ選んでください。',
  即时应答:
    '問題よん。最初のひとことを聞いたあとで、三つの返事を聞きます。その中から、最も自然な返事を一つ選んでください。',
  综合理解:
    '問題ご。長い会話を聞いて、質問に答えてください。条件や、それぞれの人の考えに注意して聞いてください。メモを取ってもかまいません。',
  shared:
    'にばん。この会話には、質問が二つあります。会話を最後まで聞いてから、それぞれの質問に答えてください。',
  first: '一つ目の質問です。',
  second: '二つ目の質問です。',
  close: 'これで聴解の問題はすべて終わりました。最後に、選んだ答えの番号を確かめてください。',
}

const labels = ['任务理解', '要点理解', '概要理解', '即时应答', '综合理解']
const numbers = 'いち に さん よん ご ろく なな はち きゅう じゅう じゅういち'.split(' ')
const seeds = { N1: 349878, N1B: 532270, N1C: 1736373 }

function clip(key: string, role: Role, text: string, voiced: string, label: string): Tape {
  const breaks = cuts[label] ?? []
  const sentences = text.split(/(?<=[。！？])/u),
    spoken = voiced.split(/(?<=[。！？])/u)
  assert.equal(spoken.length, sentences.length, label)
  const ends = [...breaks, sentences.length]
  const parts = ends.map((last, n) => {
    const first = n ? ends[n - 1] : 0
    const original = sentences.slice(first, last).join('')
    const reading = spoken.slice(first, last).join('')
    assert(
      original.trim() && reading.trim() && Math.max(original.length, reading.length) <= 150,
      'Check sentence boundaries ' + label + ' #' + n,
    )
    const pause = n === breaks.length ? 0 : label === 'N1-100:line:0' ? 250 : 220
    return { role, text: original, ...(original === reading ? {} : { spoken: reading }), pause }
  })
  assert.equal(parts.map((p) => p.text).join(''), text, label)
  return { key, group: 'exam', day: 100, parts }
}

function build() {
  const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
  const aSpeech: Record<string, { text: string }> = read('content/voice-examN1.json')
  const cues: string[] = Object.keys(read('content/voice-cue.json'))
  const cue = (prefix: string) => {
    const found = cues.filter((s) => s.startsWith(prefix))
    assert.equal(found.length, 1, prefix)
    return found[0]
  }
  const check = cue('おはようございます。')
  const headings: Record<string, string> = {
    start: cue('これから、'),
    ...Object.fromEntries(labels.map((name, i) => [name, cue('問題' + numbers[i] + '。')])),
    shared: cue('にばん。この会話'),
    first: cue('質問いち。'),
    second: cue('質問に。'),
    close: cue('以上で、'),
  }
  const tapes = new Map<string, Tape>()
  const applied = new Set<string>()
  function register(t: Tape) {
    const old = tapes.get(t.key)
    if (old) assert.deepEqual(old, t, 'Inconsistent duplicate: ' + t.key)
    else tapes.set(t.key, t)
  }
  function narration(text: string, key = text) {
    const spoken = text.replace('日和日本語', 'ひよりにほんご').replace(/^はちばん。$/, '八番。')
    register(clip(key, 'reporter', text, spoken, key))
  }
  for (const text of cues) narration(text)
  for (const [name, text] of Object.entries(reserveCues)) narration(text, 'n1-reserve-cue:' + name)
  function edition(id: Edition): Schedule {
    const orderSeed = seeds[id]
    const paper = id === 'N1' ? parseExam(id) : reservePaper(id)
    const say = (code: string) => ({ audio: id === 'N1' ? headings[code] : 'n1-reserve-cue:' + code })
    const counters = new Map<string, number>()
    assert.equal(paper.length, 101)
    assert.equal(paper[99].material, paper[100].material)
    assert.notEqual(paper[99].prompt, paper[100].prompt)
    const items = paper.slice(71).map((q: Question, index): Item => {
      const n = index + 72,
        type = q.type
      assert.equal(q.id, id + '-' + n)
      assert.equal(q.bank, '听力')
      const reply = type === '即时应答',
        summary = type === '概要理解'
      const preset = casts[id][n === 101 ? 100 : n]
      assert(preset && preset.length === (summary ? 1 : 2), q.id)
      assert.equal(new Set(preset).size, preset.length, q.id)
      const keys = recordingKeys(q)
      let at = 0
      function line(role: Role, text: string, label: string) {
        const key = keys[at++]
        assert.equal(key, id === 'N1' ? text : q.id + ':' + label, q.id)
        const canonical = id + '-' + (n === 101 ? 100 : n) + ':' + label
        let speech = id === 'N1' ? aSpeech[text]?.text : text
        assert(speech, key)
        speech = speech.replaceAll('何ですか', 'なんですか')
        for (const [surface, reading] of Object.entries(pronunciation[canonical] ?? {})) {
          assert(speech.includes(surface), canonical + ' ' + surface)
          speech = speech.replaceAll(surface, reading)
          applied.add(canonical)
        }
        register(clip(key, role, text, speech, canonical))
        return { audio: key }
      }
      const lines = q.material.split('\n').map((txt, j) => {
        // The course announcement precedes the two applicants in A100.
        const intro = id === 'N1' && n >= 100
        const role = summary ? preset[0] : intro && !j ? 'chiyo' : preset[(j - Number(intro)) % 2]
        assert(role, q.id)
        return line(role, txt, 'line:' + j)
      })
      const prompt = reply ? null : line('reporter', q.prompt, 'prompt')
      const answerVoice = reply ? preset[1] : 'reporter'
      assert(answerVoice)
      const options = spokenOptions(q)
        ? q.answers.map((txt, j) => line(answerVoice, txt, 'choice:' + j))
        : []
      assert.equal(at, keys.length, q.id)
      const count = counters.get(type) ?? 0
      counters.set(type, count + 1)
      const parts: Phase[] = []
      const order = shuffle(q.answers.length, orderSeed + n - 1)
      if (n === 72) parts.push({ fixed: 1.2 }, say('start'), { fixed: 2 })
      if (!count) parts.push(say(type), { fixed: 2.2 })
      if (n === 100) parts.push(say('shared'), { fixed: 1.5 })
      else if (n !== 101) parts.push({ audio: numbers[count] + 'ばん。' }, { fixed: 1.15 })
      if (prompt && (type === '任务理解' || type === '要点理解'))
        parts.push(prompt, { reading: type === '任务理解' ? 12 : 19 })
      if (n === 99 || n === 100) parts.push({ reading: 21 })
      if (n !== 101) for (const entry of lines) parts.push(entry, { fixed: reply ? 1 : 0.54 })
      if (n >= 100) parts.push(say(n === 100 ? 'first' : 'second'), { fixed: 0.5 })
      if (prompt) parts.push({ fixed: 1.4 }, prompt)
      if (options.length) {
        for (const [j, source] of order.entries())
          parts.push(
            { fixed: j ? 1.3 : 0.9 },
            { audio: numbers[j] + '。' },
            { fixed: 0.35 },
            options[source],
          )
      }
      parts.push({ response: reply ? 10 : type === '综合理解' ? 40 : summary ? 32 : 24 })
      for (const phase of parts)
        if ('audio' in phase) assert(tapes.has(phase.audio), q.id + ' missing ' + phase.audio)
      return { number: n, type, order, parts }
    })
    assert.deepEqual([...counters.keys()], labels)
    assert.deepEqual([...counters.values()], [5, 6, 5, 11, 3])
    return { orderSeed, check, items, closing: say('close') }
  }
  const schedule = { N1: edition('N1'), N1B: edition('N1B'), N1C: edition('N1C') }
  assert.deepEqual(applied, new Set(Object.keys(pronunciation)), 'Stale pronunciation data')
  assert.equal(tapes.size, 664)
  return { tapes: Array.from(tapes.values()), schedule }
}
export function examLines(provider: 'legacy' | 'aivis' = 'legacy'): Tape[] {
  const tapes = build().tapes
  if (provider === 'aivis') {
    // Preserve the caption and lookup key. The kana take made the first
    // question in each section sound like 一万 in 11 of 15 ASR contexts.
    const first = tapes.find((t) => t.key === 'いちばん。')
    assert(first && first.parts.length === 1 && first.parts[0].role === 'reporter')
    first.parts[0].spoken = 'イチバン。'
  }
  return tapes
}
export function examSchedule(): Record<Edition, Schedule> {
  return build().schedule
}
