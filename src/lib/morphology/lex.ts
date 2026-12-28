/**
 * Local, dictionary-backed Japanese morphology. No network, answer keys or day IDs.
 * Endings are generated from lemma classes, not from lists of example sentences.
 * A lattice preserves ambiguity (e.g. 来られる); the cheapest path is for display.
 */
import roots from './lexicon.json'

export type Pos =
  | Exclude<keyof typeof roots, 'transitive' | 'intransitive' | 'frames'>
  | 'particle'
  | 'aux'
  | 'punct'
  | 'unknown'
  | 'copula'
export type Form =
  | 'plain'
  | 'stem'
  | 'irrealis'
  | 'te'
  | 'past'
  | 'negative'
  | 'negPast'
  | 'condition'
  | 'polite'
  | 'politePast'
  | 'politeNeg'
  | 'politeNegPast'
  | 'volitional'
  | 'adjStem'
  | 'adverbial'
  | 'conditionalPast'
  | 'conditionalNeg'
export type Voice = 'basic' | 'possible' | 'passive' | 'ambiguous' | 'causative'
type Reading = { lemma: string; pos: Pos; form: Form; voice: Voice; alias: boolean }
export type Morph = Reading & { text: string; start: number; end: number }
export type Analysis = {
  text: string
  tokens: Morph[]
  left: Morph[][]
  right: Morph[][]
  edges: Set<number>
}

export const isVerb = (t: Reading | undefined) =>
  !!t && (t.pos === 'godan' || t.pos === 'ichidan' || t.pos === 'suru' || t.pos === 'kuru')
export const noun = (t: Reading | undefined) =>
  !!t && ['noun', 'verbalNoun', 'pronoun', 'number', 'suffix', 'na'].includes(t.pos)
export const ordinary = (t: Reading | undefined) =>
  !!t &&
  (isVerb(t) || t.pos === 'i' || t.pos === 'copula') &&
  ['plain', 'past', 'negative', 'negPast'].includes(t.form)
export const polite = (t: Reading) =>
  ['polite', 'politePast', 'politeNeg', 'politeNegPast'].includes(t.form)
export const inflected = (t: Reading | undefined) =>
  !!t &&
  (isVerb(t) || t.pos === 'i' || t.pos === 'copula') &&
  !['adjStem', 'stem', 'irrealis'].includes(t.form)
export const content = (t: Reading) =>
  isVerb(t) || noun(t) || t.pos === 'i' || t.pos === 'adverb' || t.pos === 'interjection'
export const negative = (t: Reading) =>
  ['negative', 'negPast', 'politeNeg', 'politeNegPast', 'conditionalNeg'].includes(t.form)
export const transitive = new Set(roots.transitive.split(' '))
export const intransitive = new Set(roots.intransitive.split(' '))
const attributes = Object.fromEntries(
  Object.entries(roots.frames).map(([key, v]) => [key, new Set(v.split(' '))]),
) as Record<keyof typeof roots.frames, Set<string>>
export const observed = (t: Morph | undefined, kind: keyof typeof roots.frames) =>
  !!t && attributes[kind].has(t.lemma)
export const japaneseCore = (s: string) => s.normalize('NFKC').replace(/\s+/gu, '')
const intl =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ja', { granularity: 'word' }) : null

// う/つ/る, む/ぶ/ぬ, く/ぐ and す take different euphonic changes.
const rows: Record<string, [string, string, string, string, string]> = {
  う: ['わ', 'い', 'え', 'お', 'って'],
  つ: ['た', 'ち', 'て', 'と', 'って'],
  る: ['ら', 'り', 'れ', 'ろ', 'って'],
  む: ['ま', 'み', 'め', 'も', 'んで'],
  ぶ: ['ば', 'び', 'べ', 'ぼ', 'んで'],
  ぬ: ['な', 'に', 'ね', 'の', 'んで'],
  く: ['か', 'き', 'け', 'こ', 'いて'],
  ぐ: ['が', 'ぎ', 'げ', 'ご', 'いで'],
  す: ['さ', 'し', 'せ', 'そ', 'して'],
}
export function bases(term: string, pos: Pos) {
  const root = term.slice(0, -1)
  const row = rows[term.slice(-1)]
  if (pos === 'godan' && row) {
    const [a, i, e, o, te] = row
    const honorific = /(?:いらっしゃ|おっしゃ|くださ|なさ|ござ)る$/.test(term)
    const exception = /(?:行く|いく|ゆく)$/.test(term)
    return {
      stem: root + (honorific ? 'い' : i),
      mizen: root + a,
      te: exception ? root + 'って' : root + te,
      ba: root + e + 'ば',
      will: root + o + 'う',
      potential: root + e,
      passive: root + a + 'れ',
      causative: root + a + 'せ',
    }
  }
  if (pos === 'ichidan') {
    return {
      stem: root,
      mizen: root,
      te: root + 'て',
      ba: root + 'れば',
      will: root + 'よう',
      potential: root + 'られ',
      passive: '',
      causative: root + 'させ',
    }
  }
  if (pos === 'kuru') {
    const ki = term === 'くる' ? 'き' : '来',
      ko = term === 'くる' ? 'こ' : '来'
    return {
      stem: ki,
      mizen: ko,
      te: ki + 'て',
      ba: term === 'くる' ? 'くれば' : '来れば',
      will: ko + 'よう',
      potential: ko + 'られ',
      passive: '',
      causative: ko + 'させ',
    }
  }
  if (pos === 'suru') {
    const head = term.slice(0, -2),
      voiced = term.endsWith('ずる')
    const stem = head + (voiced ? 'じ' : 'し')
    return {
      stem,
      mizen: stem,
      te: stem + 'て',
      ba: root + 'れば',
      will: stem + 'よう',
      potential: head + (voiced ? 'じられ' : 'でき'),
      passive: head + (voiced ? 'じられ' : 'され'),
      causative: head + (voiced ? 'じさせ' : 'させ'),
    }
  }
  return null
}
const toPast = (te: string) => te.slice(0, -1) + (te.endsWith('で') ? 'だ' : 'た')
const politeSuffixes: Record<string, Form> = {
  ます: 'polite',
  ました: 'politePast',
  ません: 'politeNeg',
  ませんでした: 'politeNegPast',
  ましょう: 'volitional',
  たい: 'plain',
  たかった: 'past',
  たくない: 'negative',
  たくなかった: 'negPast',
}
const negativeSuffixes: Record<string, Form> = {
  ない: 'negative',
  なかった: 'negPast',
  なければ: 'conditionalNeg',
  なくて: 'te',
  なかったら: 'conditionalPast',
}
const derivedSuffixes: Record<string, Form> = {
  る: 'plain',
  た: 'past',
  て: 'te',
  れば: 'condition',
  たら: 'conditionalPast',
  よう: 'volitional',
  ...negativeSuffixes,
  ...politeSuffixes,
}
const forms = new Map<string, Reading[]>()
const baseMap = new Map<string, Reading[]>()
const longest = new Map<string, number>()
function add(map: Map<string, Reading[]>, s: string, r: Reading) {
  if (!s) return
  const bucket = map.get(s)
  if (!bucket) map.set(s, [r])
  else if (
    !bucket.some(
      (t) => t.lemma === r.lemma && t.pos === r.pos && t.form === r.form && t.voice === r.voice,
    )
  )
    bucket.push(r)
  longest.set(s[0], Math.max(longest.get(s[0]) || 0, s.length))
}
function addLemma(term: string, lemma: string, pos: Pos, alias = false) {
  const push = (s: string, form: Form = 'plain', voice: Voice = 'basic') =>
    add(forms, s, { lemma, pos, form, voice, alias })
  push(term)
  const v = bases(term, pos)
  if (v) {
    const past = toPast(v.te)
    push(v.stem, 'stem')
    push(v.mizen, 'irrealis')
    if (pos === 'suru' && term.endsWith('する')) {
      push(term.slice(0, -2) + 'せ', 'irrealis')
      push(term.slice(0, -2) + 'す', 'plain')
    }
    push(v.te, 'te')
    push(past, 'past')
    push(past + 'ら', 'conditionalPast')
    push(v.ba, 'condition')
    push(v.will, 'volitional')
    const deriv = (surface: string, voice: Voice) =>
      add(baseMap, surface, { lemma, pos, form: 'stem', voice, alias })
    deriv(v.potential, pos === 'ichidan' || pos === 'kuru' ? 'ambiguous' : 'possible')
    deriv(v.passive, 'passive')
    deriv(v.causative, 'causative')
  } else if (pos === 'i') {
    const stem = term === 'いい' ? 'よ' : term.slice(0, -1)
    push(stem, 'adjStem')
    add(forms, stem + 'さ', { lemma: stem + 'さ', pos: 'noun', form: 'plain', voice: 'basic', alias })
    push(stem + 'く', 'adverbial')
    push(stem + 'くて', 'te')
    push(stem + 'くない', 'negative')
    push(stem + 'かった', 'past')
    push(stem + 'くなかった', 'negPast')
    push(stem + 'ければ', 'condition')
    push(stem + 'かったら', 'conditionalPast')
    if (term === 'いい' || term === 'よい' || term === 'ない' || term === '良い')
      push(stem + 'さ', 'adjStem')
  }
}
function prepare() {
  if (forms.size) return
  for (const [pos, terms] of Object.entries(roots)) {
    if (typeof terms !== 'string' || pos === 'transitive' || pos === 'intransitive') continue
    for (const word of terms.split(' ')) {
      const [head, reading] = word.split(':')
      addLemma(head, head, pos as Pos)
      if (reading && reading !== head) addLemma(reading, head, pos as Pos, true)
    }
  }
  for (const [s, form] of Object.entries({
    です: 'polite',
    でした: 'politePast',
    だ: 'plain',
    だった: 'past',
    だったら: 'conditionalPast',
    である: 'plain',
    であった: 'past',
    ではない: 'negative',
    じゃない: 'negative',
    ではなかった: 'negPast',
    じゃなかった: 'negPast',
    ではありません: 'politeNeg',
    じゃありません: 'politeNeg',
    ではありませんでした: 'politeNegPast',
    じゃありませんでした: 'politeNegPast',
  } as const))
    add(forms, s, { lemma: 'だ', pos: 'copula', form, voice: 'basic', alias: false })
  // These are closed grammatical classes. Lexical classes come only from the compiled corpus.
  for (const part of 'が を に と も で の は へ や か ね よ な ぞ ば ず ら り から まで しか さえ だけ など けど けれど けれども ので のに でも どころか なら ながら ばかり までも ものの つつ あげく とはいえ べく ずつ'.split(
    ' ',
  ))
    addLemma(part, part, 'particle')
  addLemma('つ', 'つ', 'suffix')
  addLemma('お', 'お', 'particle')
  addLemma('ご', 'ご', 'particle')
  addLemma('かねる', 'かねる', 'ichidan')
  addLemma('られる', 'られる', 'ichidan')
  for (const aux of 'らしい よう みたい そう はず こと もの まま のだ んです たい つもり'.split(' '))
    addLemma(aux, aux, 'aux')
}
function alternative(t: Reading, tail: string, addCandidate: (size: number, r: Reading) => void) {
  const extra =
    t.voice !== 'basic'
      ? derivedSuffixes
      : t.form === 'stem'
        ? politeSuffixes
        : t.form === 'irrealis'
          ? negativeSuffixes
          : null
  if (!extra || !tail) return
  for (const [suffix, key] of Object.entries(extra))
    if (tail.startsWith(suffix)) addCandidate(suffix.length, { ...t, form: key })
}
const stemStart =
  /^(?:[、。!?]|$|に|そう|かね|つつ|ながら|次第|始|終|出|切|き[るれっ]|直|なお|かけ|掛|続|た[がく]|なさい|にな|し(?:ま|た|て)|なければ|得|にく|やす|方|たければ)/
const punctuation = /[。、！？!?「」『』()（）:：…‥・,.“”"「」\n]/u
const kana = /^[ぁ-ゖ]+$/u
function cost(t: Morph, rest: string, natural: boolean) {
  if (t.pos === 'punct') return 0
  if (t.pos === 'unknown') return kana.test(t.text) ? 8.5 : 5
  if (t.form === 'stem' && !stemStart.test(rest) && !/^(?:ず|ざる|切|かね)/.test(rest)) return 6
  if (t.form === 'irrealis' && !/^(?:ざる|ず|ぬ|ない|なく|なか|なけ|なきゃ|れ|せ)/.test(rest)) return 7
  if (t.form === 'adjStem' && !/^(?:そう|すぎ|過ぎ|さ)/.test(rest)) return 7
  let score = t.pos === 'particle' || t.pos === 'copula' ? 1.05 : t.pos === 'aux' ? 1.4 : 1.8
  if (t.alias) score += natural ? 0.6 : 1.5
  if (natural) score -= 0.45
  if (isVerb(t) && inflected(t)) score -= 0.45
  if (t.voice !== 'basic') score += 0.15
  return score
}
/** Each node spans UTF-16 offsets in normalized text. Hidden alternatives are only
 * queried at a rule's actual boundary, never by scanning for text inside a noun. */
export function analyze(source: string): Analysis {
  prepare()
  const text = japaneseCore(source)
  const stop = new Map<number, number>()
  if (intl) for (const { index, segment } of intl.segment(text)) stop.set(index, index + segment.length)
  const len = text.length
  const left: Morph[][] = Array.from({ length: len + 1 }, () => [])
  const right: Morph[][] = Array.from({ length: len + 1 }, () => [])
  const best = new Float64Array(len + 1).fill(Infinity)
  const parent: (Morph | undefined)[] = Array(len + 1)
  best[0] = 0
  for (let start = 0; start < len; start++) {
    const ch = text[start]
    const at = stop.get(start)
    function offer(end: number, t: Reading, extraCost = 0) {
      const m = { ...t, text: text.slice(start, end), start, end }
      left[end].push(m)
      right[start].push(m)
      const price = best[start] + cost(m, text.slice(end, end + 10), at === end) + extraCost
      if (price < best[end]) {
        best[end] = price
        parent[end] = m
      }
    }
    function fallback(end: number, pos: Pos, surcharge = 0) {
      offer(
        end,
        { lemma: text.slice(start, end), pos, form: 'plain', alias: false, voice: 'basic' },
        surcharge,
      )
    }
    if (punctuation.test(ch)) {
      fallback(start + 1, 'punct')
      continue
    }
    const limit = Math.min(start + (longest.get(ch) || 0), len)
    for (let end = start + 1; end <= limit; end++) {
      const key = text.slice(start, end)
      const entries = forms.get(key)
      if (entries)
        for (const leaf of entries) {
          offer(end, leaf)
          if (leaf.form === 'stem' || leaf.form === 'irrealis')
            alternative(leaf, text.slice(end, end + 10), (delta, v) => offer(end + delta, v))
        }
      const derived = baseMap.get(key)
      if (derived)
        for (const leaf of derived) {
          alternative(leaf, text.slice(end, end + 10), (delta, v) => offer(end + delta, v))
          if (stemStart.test(text.slice(end, end + 10)) || /^(?:ず|ざる)/.test(text.slice(end, end + 2)))
            offer(end, leaf, 0.5)
        }
    }
    // Proper names, loanwords and nominal compounds remain usable without a
    // dictionary hit. Never infer verb voice or transitivity from such a span.
    if (at && at > start && at - start < 60) {
      const raw = text.slice(start, at)
      if (/^[0-9]+$/.test(raw)) fallback(at, 'number')
      else if (/^[一-龯々ヶァ-ヺーA-Za-z]+$/.test(raw) && !forms.has(raw)) fallback(at, 'noun', 0.8)
      else if (kana.test(raw) && raw.length > 1 && !forms.has(raw)) fallback(at, 'unknown')
    }
    if (!right[start].length || !right[start].some((t) => t.end === start + 1))
      fallback(start + 1, 'unknown')
  }
  const tokens: Morph[] = []
  for (let i = len; i > 0;) {
    const t = parent[i]!
    tokens.push(t)
    i = t.start
  }
  tokens.reverse()
  const edges = new Set(tokens.map((t) => t.start))
  edges.add(len)
  return { text, tokens, left, right, edges }
}

export function describe(t: Morph) {
  const label: Record<Pos, string> = {
    godan: '五段动词',
    ichidan: '一段动词',
    suru: 'サ变动词',
    kuru: 'カ变动词',
    i: 'い形容词',
    na: 'な形容词',
    noun: '名词',
    verbalNoun: 'サ变名词',
    number: '数词',
    pronoun: '代词',
    suffix: '后缀',
    adverb: '副词',
    determiner: '连体词',
    conjunction: '接续词',
    interjection: '感叹词',
    particle: '助词',
    aux: '助动成分',
    punct: '标点',
    unknown: '未确定',
    copula: '判断',
  }
  const form: Record<Form, string> = {
    plain: '原形',
    stem: '连用形',
    irrealis: '未然形',
    te: 'て形',
    past: 'た形',
    condition: 'ば形',
    negative: '否定形',
    negPast: '否定过去',
    polite: '礼貌形',
    politePast: '礼貌过去',
    politeNeg: '礼貌否定',
    politeNegPast: '礼貌否定过去',
    volitional: '意志形',
    adjStem: '词干',
    adverbial: '副词形',
    conditionalPast: 'たら形',
    conditionalNeg: '否定条件形',
  }
  const voice: Record<Voice, string> = {
    basic: '',
    possible: '可能',
    passive: '被动',
    causative: '使役',
    ambiguous: '可能或被动',
  }
  const inflect = isVerb(t) || t.pos === 'i' || t.pos === 'copula'
  return [label[t.pos], voice[t.voice], inflect ? form[t.form] : ''].filter(Boolean).join(' · ')
}
