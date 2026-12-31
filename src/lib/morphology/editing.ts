import {
  analyze,
  bases,
  isVerb,
  noun,
  ordinary,
  polite,
  type Analysis,
  type Morph,
  observed,
} from './lex'
import { brokenSoundChange } from './grammar'

export type SentenceReview = { notes: string[]; edited: string; register: 'plain' | 'polite' | 'unknown' }

/** Keep quotation marks with their text. Punctuation inside an embedded
 * quotation does not end its host sentence or count as a change of register. */
export function toSentences(input: string) {
  const out: string[] = []
  let buf = ''
  let nesting = 0
  const push = () => {
    if (buf.trim()) out.push(buf.trim())
    buf = ''
  }
  for (const ch of input) {
    if (ch === '\n') {
      push()
      nesting = 0
      continue
    }
    if (ch === '「' || ch === '『') nesting++
    if (ch === '」' || ch === '』') nesting = Math.max(0, nesting - 1)
    if (!nesting && /[。!?]$/.test(buf) && !/[。!?」』]/.test(ch)) push()
    buf += ch
  }
  push()
  return out
}
const plainEnd = /^(?:だ|だった|である|であった)$/
function register(tokens: Morph[]): SentenceReview['register'] {
  const t = tokens.filter((t) => t.pos !== 'punct' && !/^(よ|ね|か|わ|ぞ|な)$/.test(t.text)).at(-1)
  if (!t) return 'unknown'
  if (polite(t)) return 'polite'
  if (plainEnd.test(t.text) || (ordinary(t) && isVerb(t) && t.text !== 'ある')) return 'plain'
  return 'unknown'
}
const incomplete =
  /(?:けれども|ではなく|ものの|にも(?:かかわ|拘わ)らず|ので|に伴って|つつ|なければ|からといって|ないまでも|べく|といえども|なくして|をよそに|あっての|はおろか|にもまして|ざるを得|をめぐって|ないことには|どころか|に応じて|に先立って|に際して|に限らず|次第[、,]|さえ|ばかりに|ながら)[。!?]*$/
const typeOfVerb = (p: Morph) =>
  p.pos === 'kuru' ? 'カ变' : p.pos === 'suru' ? 'サ变' : p.pos === 'ichidan' ? '一段' : '五段'
const politeSuffix = /^(?:ます|ました|ません)/

/** Only suggest a replacement when a visible form warrants it.
 * A meaning-dependent distinction is a question, never a silent rewrite. */
export function reviewSentence(a: Analysis, original: string): SentenceReview {
  const notes = new Set<string>()
  let edited = original
  function advise(msg: string, originalSpan?: string, replacement?: string) {
    notes.add(msg)
    if (originalSpan && replacement != null && originalSpan !== replacement) {
      const i = edited.indexOf(originalSpan)
      if (i >= 0) edited = edited.slice(0, i) + replacement + edited.slice(i + originalSpan.length)
    }
  }
  const { text, tokens } = a
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i],
      prev = tokens[i - 1],
      next = tokens[i + 1]
    const right = text.slice(t.end)
    if (t.text === 'が' && prev && noun(prev) && next && isVerb(next)) {
      const alive = observed(prev, 'animate')
      const object = observed(prev, 'inanimate') || observed(prev, 'portable')
      if (alive && !object && next.lemma === 'ある')
        advise('「' + prev.text + '」如果指人或动物，存在通常用「いる」。如「犬がいます」。')
      if (object && !alive && next.lemma === 'いる')
        advise('「' + prev.text + '」若指物品，存在通常用「ある」。如「机の上に鍵があります」。')
    }
    if (t.form === 'te' && isVerb(t)) {
      const broken = brokenSoundChange(a, t.end)
      if (broken)
        advise(
          '「' + broken.verb + '」接て时应按词尾变化，试改成「' + broken.expected + '」。',
          broken.actual,
          broken.expected,
        )
    }
    if (t.pos === 'pronoun' && /^わ(?!か[るりっら]|すれ|たし)[ぁ-ゖァ-ヺ一-龯]/.test(right)) {
      advise('话题助词读作わ，写作「は」。', t.text + 'わ', t.text + 'は')
    }
    if (t.pos === 'i' && t.form === 'plain') {
      const stem = t.text === 'いい' ? 'よ' : t.text.slice(0, -1)
      if (/^でした/.test(right))
        advise('い形容词的过去式先把い换成かった，再接です。', t.text + 'でした', stem + 'かったです')
      if (next?.text === 'な' && noun(tokens[i + 2]) && !/^なら/.test(right))
        advise('い形容词直接修饰名词，不用再加な。', t.text + 'な', t.text)
    }
    if (t.pos === 'na' && /^い(?:です|でした|な|。)/.test(right))
      advise('这里是な形容词。句末直接接です，修饰名词时接な。', t.text + 'い', t.text)
    // Match actual conjugation paradigm rather than enumerating verbs by spelling.
    if (isVerb(t)) {
      const base = bases(t.lemma, t.pos)
      if (!base) continue
      if (t.form === 'plain' && t.text === t.lemma && politeSuffix.test(right) && !t.alias) {
        advise(
          '「' + t.lemma + '」是' + typeOfVerb(t) + '动词，ます前用连用形「' + base.stem + '」。',
          t.text + 'ま',
          base.stem + 'ま',
        )
      }
      if (t.form === 'plain' && t.text === t.lemma && right.startsWith('ながら') && !t.alias)
        advise('同时动作使用动词连用形＋ながら。', t.text + 'ながら', base.stem + 'ながら')
      if (t.form === 'polite' && right.startsWith('た') && t.text.endsWith('ます'))
        advise('礼貌过去式把ます换成ました。', t.text + 'た', t.text.slice(0, -2) + 'ました')
      if (t.form === 'stem' && t.pos === 'godan' && next?.text === 'て' && !base.te.startsWith(t.text))
        advise('「' + t.lemma + '」接て时会发生音便。这里写「' + base.te + '」。', t.text + 'て', base.te)
      if (t.form === 'politePast' && right.startsWith('です'))
        advise('礼貌过去式已经含ました，不必再接です。', t.text + 'です', t.text)
    }
    if (
      t.pos === 'particle' &&
      next?.pos === 'particle' &&
      ((t.text === 'を' && next.text === 'を') ||
        (t.text === 'に' && next.text === 'に' && isVerb(tokens[i + 2])))
    )
      advise('相邻助词重复。先找名词与谓语，再保留一个关系标记。', t.text + next.text, t.text)
    if (t.text === 'を' && /^です[。!?]?$/.test(right) && noun(prev))
      advise(
        '名词后可直接接「です」。「を」后通常接表示动作的谓语。',
        prev.text + 'をです',
        prev.text + 'です',
      )
  }
  // These closed idioms and auxiliary combinations are independent of subject matter.
  for (const m of text.matchAll(/こん(?:にち|ばん)わ/g)) {
    advise('寒暄语结尾的わ音保留助词写法「は」。', m[0], m[0].slice(0, -1) + 'は')
  }
  if (/でわ(?:ありません|ない|なかった)/.test(text))
    advise('名词的否定形式用「では」，口语里也常用「じゃ」。', 'でわ', 'では')
  if (/(?:です|ます)です[。!?]?$|ですます/.test(text) && !/ましたです/.test(text))
    advise('一个谓语只需要一次礼貌标记。动词接ます，名词接です。')
  if (
    /(?:はを|はが|にを|をが|がを)(?:です|でした|では)|(?:^|[、。])(?:私|わたし)は(?:です|でした)/.test(
      text,
    )
  )
    advise('话题后需补出身份或内容，例如「私は学生です」。检查是否多写了助词。')
  if (text.match(/(?:をを|にに)(?=[一-龯])/)) advise('助词可能重复。逐一确认它们分别连接的成分。')
  if (text.match(/いいかった/)) advise('いい的过去式来自よい，写「よかった」。', 'いいかった', 'よかった')
  if (/(?:を|に)(?:行いて|行きて|行いた[。!?])/.test(text))
    advise('表示去的「行く」变为「行って／行った」。注意和「行う」的活用分开。')
  if (/を閉ま(?:る|り|っ|ら)|を壊れ(?:る|まし)|を直(?:る|りま|った)/.test(text))
    advise('请核对自他动词。「窓を閉める」强调人去关窗，「窓が閉まる」说明状态改变。')
  if (/(?:窓|扉|ドア)が(?:開け|閉め)ま(?:した|す)/.test(text))
    advise('若是窗或门自己发生变化，用開く或閉まる。若有人操作，用を标出动作对象。')
  if (/に(?:勉強し|本を読|食事をし)(?:てい|ます|ました|んだ。|む。)/.test(text))
    advise('如果前面说的是活动发生的地点，通常用で。移动的目的地和存在地点才常用に。')
  if (/(?:私|僕|わたし)が[^。、「」が]{1,12}に[^。、が]{1,16}[てで]くれ(?:まし|る|た)/.test(text))
    advise('核对授受方向。别人为我做用「相手が～てくれた」。如果我为别人做，可检查「あげる」是否合适。')
  if (/先生が[^。、]{0,14}(?:申しました|伺いました|拝見しました)/.test(text))
    advise('核对动作人和内外关系。抬高老师时常用「おっしゃる・いらっしゃる・ご覧になる」。')
  if (/おっしゃられ|ご覧になられ|お読みになられ/.test(text))
    advise('疑似双重敬语。保留一层尊敬表达即可，例如「ご覧になる」。')
  if (/(?:すごく|とても)に(?=[一-龯])/.test(text)) advise('程度副词通常直接修饰后面的词，不另加に。')
  if (/のためにので|からので|のでから|けれどもが、/.test(text))
    advise('连接成分可能重复。确认是在说明理由，还是在表达转折。')
  if (/したにもかかわらずに/.test(text))
    advise('这一让步接续后直接接主句，不再加に。', 'したにもかかわらずに', 'したにもかかわらず')
  if (/(?:し|する)ざるを/.test(text))
    advise('サ变动词「する」接ざる时变为「せざる」。', text.match(/(?:し|する)ざるを/)?.[0], 'せざるを')
  if (/するべくだ|すべくです/.test(text))
    advise('表示目的的べく之后还需要具体行动。若要表示应该做，使用べきだ。')
  if (/ではありませんない|ませんでしたです|限らないですです/.test(text))
    advise('已经表达了否定或礼貌，检查句尾是否重复。')
  if (/[，．]/.test(original)) advise('日语通常用「、」「。」断开从句和句末。')
  if (!/[。!?」』]$/.test(text)) advise('在句末补上「。」或「？」。')
  if (!/[ぁ-ゖァ-ヺ]/.test(text)) advise('这句还没有假名。请核对日语助词、活用和句尾。')
  if (/(.{2,9})\1\1|([ぁ-ゖァ-ヺ一-龯])\2\2\2/.test(text))
    advise('发现连续重复的片段，请检查是否误粘贴。')
  if (incomplete.test(text))
    advise(
      '接续后缺少主句。正式写作请补出结果或立场。' +
        (/ないまでも/.test(text) ? '可用「せめて」引出底线。' : ''),
    )
  return { edited, notes: [...notes], register: register(tokens) }
}

/** Fold kanji and kana at token boundaries. Homophones are only clues:
 * the user still needs to verify which meaning was intended. */
export function lexicalKeys(a: Analysis) {
  const keys = new Set<string>()
  for (const token of a.tokens) {
    if (noun(token) || isVerb(token) || token.pos === 'i') {
      keys.add(token.lemma)
      keys.add(token.text)
    }
  }
  return keys
}
export function includesLexeme(lines: Analysis[], term: string, reading: string) {
  const forms = [term, reading].map((s) => analyze(s))
  return lines.some((a) => {
    const keys = lexicalKeys(a)
    return forms.some((f) => {
      if (keys.has(f.text)) return true
      const target = f.tokens.filter((t) => t.pos !== 'punct')
      if (!target.length) return false
      return a.tokens.some((_t, i) =>
        target.every((k, j) => {
          const x = a.tokens[i + j]
          return (
            !!x &&
            (x.lemma === k.lemma ||
              x.text === k.text ||
              a.left[x.end].some((alt) => alt.start === x.start && alt.lemma === k.lemma))
          )
        }),
      )
    })
  })
}
