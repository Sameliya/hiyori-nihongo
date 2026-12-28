import {
  type Analysis,
  type Morph,
  content,
  describe,
  inflected,
  isVerb,
  noun,
  ordinary,
  intransitive,
  transitive,
  observed,
  bases,
} from './lex'

/** A match is evidence for a grammatical construction, never a semantic verdict. */
export type Evidence = { surface: string; basis: string; start: number; end: number }
type Match = Evidence | undefined
type Rule = (a: Analysis) => Match
type Guard = (t: Morph, a: Analysis) => boolean

const sentenceEnd = /[。!?]/u
const clauseEnd = /[。、,!?]/u
function evidence(a: Analysis, start: number, end: number, basis: string): Evidence {
  return { surface: a.text.slice(start, end), basis, start, end }
}
function backed(a: Analysis, t: Morph) {
  return a.edges.has(t.start) && !sentenceEnd.test(a.text.slice(t.start, t.end))
}
function left(a: Analysis, end: number, where: Guard) {
  const main = a.tokens.find((t) => t.end === end)
  if (main && where(main, a)) return main
  return a.left[end]?.find((t) => backed(a, t) && where(t, a))
}
function right(a: Analysis, start: number, where: Guard) {
  const main = a.tokens.find((t) => t.start === start)
  if (main && where(main, a)) return main
  return a.right[start]?.find((t) => a.edges.has(t.end) && where(t, a))
}
function partAfter(a: Analysis, i: number) {
  const out: Morph[] = []
  for (const t of a.tokens) {
    if (t.end <= i) continue
    if (sentenceEnd.test(t.text)) break
    if (t.start >= i) out.push(t)
  }
  return out
}
const terminalPredicate = (t: Morph) =>
  inflected(t) && !['te', 'condition', 'conditionalNeg', 'conditionalPast', 'adverbial'].includes(t.form)
function remainingClause(a: Analysis, end: number) {
  const tail = partAfter(a, end)
  if (!tail.length) return false
  const first = tail.find((t) => t.pos !== 'punct')
  if (!first || first.pos === 'copula' || /^(?:を|が|です|ます)$/.test(first.text)) return false
  return tail.some((t) => terminalPredicate(t) || /^(?:ください|下さい|ほしい|べき|なさい)$/.test(t.text))
}
const verbBase: Guard = (t) => isVerb(t) && t.form === 'plain' && !/たい$/.test(t.text)
const verbStem: Guard = (t, a) =>
  isVerb(t) &&
  t.form === 'stem' &&
  !(t.alias && t.text.length === 1 && a.tokens.some((n) => n.start === t.start && n.pos === 'particle'))
const predicate: Guard = (t) => ordinary(t) && t.pos !== 'copula'
const baseOrNegative: Guard = (t) => isVerb(t) && (t.form === 'plain' || t.form === 'negative')
const plainOrNoun: Guard = (t) => ordinary(t) || noun(t)
const activeTa: Guard = (t) => isVerb(t) && t.form === 'past'
const partitive: Guard = (t, a) => t.text === 'の' && !!left(a, t.start, noun)
const nominal: Guard = (t) => noun(t) || t.text === 'こと' || t.text === 'もの'
const relative: Guard = (t, a) =>
  predicate(t, a) ||
  partitive(t, a) ||
  (t.text === 'な' && !!left(a, t.start, (x) => x.pos === 'na')) ||
  (t.pos === 'copula' && /である|だった|ではない/.test(t.text))
const negativeStem: Guard = (t, a) =>
  isVerb(t) && (t.form === 'irrealis' || ((t.pos === 'ichidan' || t.voice !== 'basic') && verbStem(t, a)))
const suffixEnd =
  /^(?:$|[。！？!?、,」』”]|よ|ね|な|ぞ|か[。!?]|し[、,]|と思|と(?:い|言|答|聞|分|考)|ので|のに|ほど|けれど|が[、,]|から|でしょう|です|だろう|んです|という|もの|こと|わけ|はず|人|ため|のだ)/
type Follow = 'clause' | 'finite' | 'noun' | 'either' | 'predicate'
function checkFollow(a: Analysis, end: number, how: Follow) {
  const after = a.text.slice(end)
  if (how === 'clause') return remainingClause(a, end)
  if (how === 'noun') return !!right(a, end, nominal)
  if (how === 'predicate') return !!right(a, end, (t) => isVerb(t) || t.pos === 'i' || t.pos === 'copula')
  if (suffixEnd.test(after)) return true
  if (how === 'either') return remainingClause(a, end)
  return false
}
/** Match a bound construction only when its left attachment and its right
 * continuation agree with the dictionary form. Lookahead preserves alternatives. */
function attach(
  pattern: RegExp,
  head: Guard,
  how: Follow,
  reason: string,
  extra?: (a: Analysis, word: Morph, end: number, mark: string) => boolean,
): Rule {
  const matcher = new RegExp(pattern.source, 'gu')
  return (a) => {
    for (const match of a.text.matchAll(matcher)) {
      const start = match.index,
        end = start + match[0].length
      const prior = left(a, start, head)
      if (!prior || !checkFollow(a, end, how) || (extra && !extra(a, prior, end, match[0]))) continue
      return evidence(a, prior.start, end, describe(prior) + '。' + reason)
    }
  }
}
const any =
  (...patterns: Rule[]): Rule =>
  (a) => {
    for (const rule of patterns) {
      const result = rule(a)
      if (result) return result
    }
  }
const byToken =
  (find: (a: Analysis, t: Morph, i: number) => Match): Rule =>
  (a) => {
    for (let i = 0; i < a.tokens.length; i++) {
      const result = find(a, a.tokens[i], i)
      if (result) return result
    }
  }
const particle = (t: Morph | undefined, p: string) => !!t && t.text === p && t.pos === 'particle'
function prevClause(a: Analysis, idx: number) {
  let start = idx
  while (start > 0 && !clauseEnd.test(a.tokens[start - 1].text)) start--
  return a.tokens.slice(start, idx)
}
function particleLeft(a: Analysis, idx: number, allowed: RegExp) {
  const before = prevClause(a, idx)
  for (let i = before.length - 1; i > 0; i--) {
    if (before[i].pos === 'particle' && allowed.test(before[i].text) && noun(before[i - 1]))
      return before[i]
  }
}
function distinct(a: Analysis, t: Morph) {
  const group = a.left[t.end]
  return [t, ...group.filter((e) => e !== t && e.start === t.start)]
}
const topicJudgment: Rule = byToken((a, t, i) => {
  if (!particle(t, 'は') || !noun(a.tokens[i - 1])) return
  const tail = partAfter(a, t.end)
  const cop = tail.findIndex((y) => y.pos === 'copula' && y.text === 'です')
  if (cop < 1 || !noun(tail[cop - 1]) || !tail.slice(0, cop).some((x) => noun(x) && x.pos !== 'na'))
    return
  if (tail.slice(0, cop).some((x) => x.pos === 'particle' && /^(を|が)$/.test(x.text))) return
  return evidence(a, t.start, tail[cop].end, '「は」提出话题，后面是名词性成分和礼貌判断「です」。')
})
const demonstrative: Rule = byToken((a, t) => {
  if (t.pos !== 'pronoun' || !/^(これ|それ|あれ)$/.test(t.text)) return
  if (/^(?:から|まで|ほど|なら|でも|だけ|ぐらい|くらい|でこそ|ば|ども)/.test(a.text.slice(t.end))) return
  if (!partAfter(a, t.end).some(terminalPredicate)) return
  return evidence(a, t.start, t.end, '指示代词本身可以作话题或宾语。再确认物品离谁更近。')
})
const genitive: Rule = byToken((a, t, i) => {
  if (!particle(t, 'の') || !noun(a.tokens[i - 1])) return
  const object = a.tokens[i + 1]
  if (!noun(object) || object.pos === 'suffix' || object.text === 'ものの') return
  return evidence(a, a.tokens[i - 1].start, object.end, 'の前后各有名词性成分，前一项限定后一项。')
})
const existence: Rule = byToken((a, t, i) => {
  if (
    !isVerb(t) ||
    !/^(いる|ある|居る|有る)$/.test(t.lemma) ||
    !terminalPredicate(t) ||
    a.tokens[i - 1]?.form === 'te'
  )
    return
  const earlier = prevClause(a, i)
  const at = earlier.find((y, j) => particle(y, 'に') && noun(earlier[j - 1]))
  const subject = earlier.find((y, j) => /^(?:が|は|も)$/.test(y.text) && noun(earlier[j - 1]))
  if (!at || !subject) return
  return evidence(
    a,
    Math.min(at.start, subject.start),
    t.end,
    '找到地点「に」和存在的对象。检查是人和动物「いる」，还是物品「ある」。',
  )
})
export function brokenSoundChange(a: Analysis, end: number) {
  if (!/[てで]/.test(a.text[end - 1]) || end < 3) return
  const joined = a.left[end - 1]?.find(
    (y) =>
      y.pos === 'godan' &&
      y.form === 'stem' &&
      !y.alias &&
      a.edges.has(y.start) &&
      /[一-龯]/.test(y.text),
  )
  if (
    !joined ||
    a.left[end].some((other) => other.start === joined.start && other.form === 'te' && !other.alias)
  )
    return
  const actual = a.text.slice(joined.start, end),
    expected = bases(joined.lemma, joined.pos)?.te
  if (expected && actual !== expected) return { actual, expected, verb: joined.lemma }
}
const te = (pattern: RegExp, explain: string, filter?: Guard): Rule =>
  byToken((a, t) => {
    if (!isVerb(t) || t.form !== 'te' || (filter && !filter(t, a))) return
    if (brokenSoundChange(a, t.end)) return
    const after = a.text.slice(t.end)
    const m = after.match(pattern)
    if (!m) return
    return evidence(a, t.start, t.end + m[0].length, '「' + t.lemma + '」的て形。' + explain)
  })
const pace = (form: Morph['form'][], reason: string, needsResult = false): Rule =>
  byToken((a, t) => {
    if (
      !form.includes(t.form) ||
      (!isVerb(t) && (!needsResult || (t.pos !== 'i' && t.pos !== 'copula'))) ||
      (needsResult && !remainingClause(a, t.end))
    )
      return
    return evidence(a, t.start, t.end, describe(t) + '。' + reason)
  })
const request: Rule = byToken((a, t, i) => {
  if (!particle(t, 'を') || !noun(a.tokens[i - 1])) return
  const m = /^([^。、!?]{0,12})(?:ください|下さい)(?=$|[。!?よね」])/.exec(a.text.slice(t.end))
  if (!m || /[てで]$/.test(m[1])) return
  const mid = a.tokens.filter((n) => n.start >= t.end && n.end <= t.end + m[1].length)
  if (mid.some((x) => isVerb(x) || (x.pos === 'particle' && !/^(?:だけ|ずつ)$/.test(x.text)))) return
  return evidence(
    a,
    a.tokens[i - 1].start,
    t.end + m[0].length,
    '「を」标出所要的物品，数量可以放在ください前。',
  )
})
const location: Rule = byToken((a, t, i) => {
  if (
    !particle(t, 'で') ||
    !noun(a.tokens[i - 1]) ||
    (observed(a.tokens[i - 1], 'portable') && !observed(a.tokens[i - 1], 'location')) ||
    /^(?:ある|あっ|ござい|は(?:な|あり|$)|もい|す)/.test(a.text.slice(t.end))
  )
    return
  const action = partAfter(a, t.end).find(
    (n) => isVerb(n) && !['ある', 'いる'].includes(n.lemma) && (terminalPredicate(n) || n.form === 'te'),
  )
  if (
    !action ||
    (observed(a.tokens[i - 1], 'vehicle') && /^(?:行く|来る|帰る|通う|向かう)$/.test(action.lemma))
  )
    return
  return evidence(
    a,
    a.tokens[i - 1].start,
    t.end,
    '「で」后面有动作「' + action.lemma + '」。核对前面是否指动作发生的场所。',
  )
})
const adjective: Rule = byToken((a, t, i) => {
  const next = a.tokens[i + 1]
  if (t.pos === 'i' && t.form === 'plain' && t.lemma !== 'ない' && noun(next))
    return evidence(a, t.start, next.end, 'い形容词以原形直接修饰名词。')
  if (t.pos === 'na' && next?.text === 'な' && noun(a.tokens[i + 2]))
    return evidence(a, t.start, a.tokens[i + 2].end, 'な形容词与名词之间用「な」衔接。')
})
const dualVerbs: Rule = byToken((a, t, i) => {
  if (!isVerb(t) || !inflected(t)) return
  const role = particleLeft(a, i, /^[がを]$/)
  if (!role) return
  const family = t.lemma.match(/^[一-龯]+/)?.[0]
  if (!family) return
  // Only contrast real paired stems, not an arbitrary object followed by a verb.
  const candidates = role.text === 'が' ? transitive : intransitive
  const appropriate = role.text === 'が' ? intransitive : transitive
  const hasMate = [...candidates].some((word) => word !== t.lemma && word.startsWith(family))
  if (t.lemma !== '開く' && (!appropriate.has(t.lemma) || !hasMate)) return
  return evidence(
    a,
    role.start,
    t.end,
    role.text === 'が'
      ? '「が」标记发生变化的事物。注意把结果与人为动作分开。'
      : '「を」标出受到操作的对象。核对谁做了这个动作。',
  )
})
const alternating: Rule = (a) => {
  const starts = a.tokens.filter((t) => activeTa(t, a) && a.text[t.end] === 'り')
  for (const [i, v] of starts.entries()) {
    if (!i || sentenceEnd.test(a.text.slice(starts[i - 1].end, v.start))) continue
    const tail = a.text
      .slice(v.end + 1)
      .match(/^(?:と)?(?:する|し(?:た|て|ます|ました|たい|ません|ながら)|しています|せず)/)
    if (tail)
      return evidence(
        a,
        starts[i - 1].start,
        v.end + 1 + tail[0].length,
        '两组た形后都接「り」，最后用する的活用交代时态与礼貌。',
      )
  }
}
const voice = (potential: boolean): Rule =>
  byToken((a, t, i) => {
    if (!isVerb(t) || !inflected(t)) return
    const actor = !!particleLeft(a, i, /^に$/)
    const choices = distinct(a, t)
    const chosen = choices.find((y) =>
      potential
        ? y.voice === 'possible' || (y.voice === 'ambiguous' && !actor) || y.lemma === 'できる'
        : y.voice === 'passive' || (y.voice === 'ambiguous' && actor),
    )
    if (!chosen) return
    return evidence(
      a,
      t.start,
      t.end,
      '「' +
        chosen.lemma +
        '」在这里有' +
        (potential ? '可能形' : '被动形') +
        '线索。' +
        (chosen.voice === 'ambiguous'
          ? '一段动词的「られる」也有别的用法，需要结合施事判断。'
          : '请用前面的助词复核动作方向。'),
    )
  })
function deferential(respect: boolean): Rule {
  return byToken((a, t) => {
    const special = respect
      ? /^(?:いらっしゃる|おっしゃる|召し上がる|なさる)$/
      : /^(?:伺う|申し上げる|参る|拝見|いただく|致す|申す)$/
    if (
      special.test(t.lemma) &&
      (inflected(t) || a.text.slice(t.end).match(/^(?:します|した|する|いたし)/))
    )
      return evidence(
        a,
        t.start,
        t.end,
        respect
          ? '专用尊敬表达，核对动作是否属于需要尊敬的一方。'
          : '专用谦让表达，核对是否在讲自己一方的行动。',
      )
    if (!/^[おご御]/.test(t.text)) return
    const tail =
      /^([一-龯ぁ-ゖ]{1,12}?)(になる|になり(?:ます|ました|ません)|になった|になって|いたし(?:ます|ました)|し(?:ます|ました|た|て)|する)/.exec(
        a.text.slice(t.start + 1),
      )
    if (!tail || tail[2].startsWith('に') !== respect) return
    const base = a.right[t.start + 1].find(
      (n) =>
        n.text === tail[1] && (verbStem(n, a) || n.pos === 'verbalNoun' || /^(?:覧|存じ)$/.test(n.text)),
    )
    if (!base) return
    return evidence(
      a,
      t.start,
      t.start + 1 + tail[0].length,
      respect ? '前缀和「になる」抬高动作人。' : '前缀和「する」相连，用于自己向对方做的事。',
    )
  })
}
const proportion: Rule = byToken((a, t) => {
  if (t.form !== 'condition') return
  const after = a.text.slice(t.end).match(/^[、,]?/)
  const start = t.end + (after?.[0].length || 0)
  const repeat = a.right[start]?.find(
    (r) => r.lemma === t.lemma && r.form === 'plain' && /^ほど/.test(a.text.slice(r.end)),
  )
  if (!repeat || !remainingClause(a, repeat.end + 2)) return
  return evidence(
    a,
    t.start,
    repeat.end + 2,
    '两处都来自「' + t.lemma + '」，前一处是ば形，后一处用原形接ほど。',
  )
})
const minimumCondition: Rule = byToken((a, t, i) => {
  if (
    t.text !== 'さえ' ||
    i === 0 ||
    (!content(a.tokens[i - 1]) && !/^[にでと]$/.test(a.tokens[i - 1].text))
  )
    return
  for (const y of partAfter(a, t.end)) {
    if (clauseEnd.test(y.text) || y.start - t.end > 25) return
    if (y.form === 'condition' && remainingClause(a, y.end))
      return evidence(a, t.start, y.end, '「さえ」与后面的ば形组成最低条件。')
  }
})

const appearance: Rule = attach(
  /そう(?:です|だ|な|に|で|もない|にない|もありません)/,
  (t, a) =>
    verbStem(t, a) || (t.form === 'adjStem' && t.text !== 'な' && t.text !== 'よ') || t.pos === 'na',
  'either',
  '接在动词连用形或形容词词干后，表达眼前的迹象。',
  (a, t, _, marker) => {
    const before = left(a, t.end, (n) => ordinary(n) && n.text.length >= t.text.length)
    if (before && before.pos === 'i' && before.text.endsWith('い') && before.lemma !== t.lemma)
      return false
    if (marker.endsWith('な') || marker.endsWith('に'))
      return partAfter(a, t.end + marker.length).length > 0
    return true
  },
)
const inProgress: Rule = attach(
  /最中(?:に|です|で|だ)/,
  (t, a) =>
    partitive(t, a) ||
    (isVerb(t) && /^(?:いる|いた)$/.test(t.text) && !!left(a, t.start, (y) => y.form === 'te')),
  'either',
  '「の」或「ている」说明当时正在进行的活动。',
  (a, _t, end, k) => !k.endsWith('に') || remainingClause(a, end),
)
function compound(second: RegExp, basis: string): Rule {
  return (a) => {
    for (const match of a.text.matchAll(second)) {
      const prior = left(a, match.index, verbStem)
      if (!prior) continue
      const final = a.right[match.index].find(
        (t) => isVerb(t) && inflected(t) && a.edges.has(t.end) && t.text.startsWith(match[0]),
      )
      if (final) return evidence(a, prior.start, final.end, '「' + prior.lemma + '」的连用形。' + basis)
    }
  }
}
const course: Record<string, Rule> = {
  '～は～です': topicJudgment,
  'これ・それ・あれ': demonstrative,
  '名词＋の＋名词': genitive,
  '～に～がある・いる': existence,
  '～へ行く': attach(
    /へ/,
    nominal,
    'predicate',
    'へ给出移动方向。',
    (a, _t, end) =>
      !!right(a, end, (t) => isVerb(t) && /^(?:行く|いく|来る|くる|帰る|かえる)$/.test(t.lemma)),
  ),
  '时刻＋に': (a) => {
    const m = /(?:[0-9一二三四五六七八九十何]+時(?:半|[0-9一二三四五六七八九十]+分)?|正午)に/gu
    for (const hit of a.text.matchAll(m)) {
      const end = hit.index + hit[0].length
      if (remainingClause(a, end))
        return evidence(a, hit.index, end, '「に」标出一个具体钟点。再核对前后动作的先后。')
    }
  },
  '～をください': request,
  '场所＋で': location,
  い形容词与な形容词: adjective,
  '～ました・～ませんでした': pace(['politePast', 'politeNegPast'], '礼貌体把过去时标在ます的变化上。'),
  '～ませんか': attach(
    /か/,
    (t) => isVerb(t) && t.form === 'politeNeg',
    'finite',
    '礼貌否定加疑问语气，可以用来邀请对方。',
  ),
  '～てください': te(
    /^(?:ください|下さい)(?!ま|ませ|ました)/,
    '接ください提出动作请求。',
    (t) => !t.text.endsWith('なくて'),
  ),
  '～ている': te(
    /^(?:いる|いた|います|いました|いません|いない|いなかった|いて)/,
    'いる可以表达动作进行或变化后的状态。',
  ),
  '～ないでください': attach(
    /で(?:ください|下さい)/,
    (t) => isVerb(t) && t.form === 'negative',
    'finite',
    '在ない形后接でください，请对方不要做这件事。',
  ),
  '～たい': attach(
    /た(?:かった|くなかった|くない|い)/,
    verbStem,
    'either',
    '动词连用形接たい，标明愿望。',
  ),
  自动词与他动词: dualVerbs,
  '～てある': te(
    /^(?:ある|あった|あります|ありました|ありません|あって)/,
    '先有动作，再有有意留下的状态。',
    (t) =>
      !intransitive.has(t.lemma) &&
      t.voice !== 'passive' &&
      (transitive.has(t.lemma) || observed(t, 'objectVerb') || t.pos === 'suru'),
  ),
  '～たことがある': attach(
    /こと(?:が|は|も)(?:あ(?:ります|りました|りません|る|った|って)|ない|なかった)/,
    activeTa,
    'either',
    'た形将过去经历作为一件事提出来。',
  ),
  '～たり～たりする': alternating,
  '～てもいい': te(/^も(?:いい|よい|良い|よろしい|よかった)/, 'て形后追问或表示许可。'),
  '～なければならない': any(
    attach(
      /な(?:らない|らなかった|らなければ|りません(?:でした)?|らなくて)/,
      (t) => t.form === 'conditionalNeg',
      'either',
      '否定的条件形与ならない呼应，表示必须。',
    ),
    attach(/なきゃ(?:ならない|いけない)?/, negativeStem, 'finite', '口语中把なければ缩成なきゃ。'),
  ),
  '～てくれる・～てあげる': te(
    /^(?:くれ|あげ|くれる|あげる)(?:る|た|ます|ました|て|ない|ません|よう)/,
    '回到前面的动作人，核对谁从中受益。',
  ),
  '～てもらう': te(
    /^(?:もら(?:う|っ|え|い|わ)|いただ(?:く|い|け|き|か))/,
    '以动作受益者为观察点，请求或接受帮助。',
  ),
  '～つもりだ': attach(
    /つもり(?:です|だ|で|は|が|だった|でした)/,
    baseOrNegative,
    'either',
    '辞书形表示打算做，ない形表示打算不做。',
  ),
  '～たら': pace(['conditionalPast'], 'たら之后给出条件成立时的结果。', true),
  '～と（恒常条件）': attach(
    /と(?!き|ころ|思|おも|言|いう|いっ|聞|感じ|して|は|同時|び|なり|も)/,
    ordinary,
    'clause',
    '普通形后面的と引出规律或可预期的变化。再确认它不是引语。',
  ),
  '～なら': attach(
    /なら(?!では|な(?:い|か|け)|れ|せ|び|す$|った|ん|ず|し(?:て|た)|ま(?:す|し))(?:ば)?/,
    (t, a) => plainOrNoun(t, a) || (t.text === 'だけ' && !!left(a, t.start, nominal)),
    'clause',
    '用なら接住既有话题或假设，再给出建议。',
  ),
  '～ば': any(
    pace(['condition', 'conditionalNeg'], 'ば形提出条件。', true),
    attach(/ならば/, nominal, 'clause', '名词、な形容词可接ならば。'),
  ),
  动词可能形: voice(true),
  '～ながら': attach(
    /ながら(?!も)/,
    verbStem,
    'clause',
    '连用形接ながら表示同时进行，核对前后动作是否由同一人完成。',
  ),
  '～そうだ（样态）': appearance,
  '～と思う': attach(
    /と(?:思|おも)(?:います|いました|わない|った|って|う)/,
    ordinary,
    'either',
    'と前是个人判断，名词、な形容词的肯定式应保留だ。',
  ),
  受身形: voice(false),
  'お～になる': deferential(true),
  'お～する・ご～する': deferential(false),
  '～直す': compound(/直|なお/gu, '接直す，表示重新进行前面的动作。'),
  '～かける': attach(
    /(?:かけ|掛け)(?:の|る|た|て|ます|まし|だ|で|を|に)/,
    verbStem,
    'either',
    '连用形后接かけ，结合场景核对动作是否只做到一半。',
  ),
  '～切る': compound(/切|き/gu, '接切る构成复合动词。核对语境是否表达彻底完成。'),
  '～たところ': attach(
    /ところ(?!です|だ|に|まで|へ|を|は|が|で)/,
    activeTa,
    'clause',
    '做完前面的事之后，发现了后项结果。',
  ),
  '～たばかり': attach(
    /ばかり(?:です|だ|で|な|の|に|だっ)?/,
    activeTa,
    'either',
    'ばかり前有动词的た形，表达主观上刚做完。',
  ),
  '～最中に': inProgress,
  '～うちに': attach(/(?:うち|内)に/, relative, 'clause', '前面的状态或时间段限定了动作发生的窗口。'),
  '～たびに': attach(
    /(?:たび|度)に/,
    (t, a) => verbBase(t, a) || partitive(t, a),
    'clause',
    '每次前项发生，都会引出后项。',
  ),
  '～おかげで': attach(
    /(?:おかげ|お陰)(?:です|だ|で|さま(?:で|です))/,
    relative,
    'either',
    '指出促成结果的原因，通常带有感谢。',
  ),
  '～せいで': attach(/せい(?:です|だ|で|か)/, relative, 'either', '点出说话人认为导致不良后果的因素。'),
  '～によると': attach(/によ(?:ると|れば)/, nominal, 'clause', '消息来源放在前面，后文再交代消息内容。'),
  '～ということだ': attach(
    /(?:という|との)こと(?:です|だ|でした|だった)/,
    plainOrNoun,
    'finite',
    '提示转述或归纳的内容，复核信息来自谁。',
  ),
  '～ように言われる': attach(
    /ように(?:言|い)われ(?:る|た|ます|ました|て)/,
    baseOrNegative,
    'either',
    '收到的指示放在ように前，被要求的人是句子的观察点。',
  ),
  '～ことになっている': attach(
    /ことになって(?:います|いました|いる|いた|いて|いません)/,
    baseOrNegative,
    'either',
    '用「なる」陈述已有的规定或安排。',
  ),
  '～に代わって': attach(
    /に(?:代|か)わ(?:って|り)/,
    nominal,
    'clause',
    '前面是被替代的人或角色，后面是实际行动。',
  ),
  '～にとって': attach(
    /にとって(?:の)?/,
    nominal,
    'clause',
    '前面的名词是后续判断所依据的立场。',
    (a, t) => a.text[t.start - 1] !== 'を',
  ),
  '～に比べて': attach(
    /に(?:比|くら)べ(?:て|ると|、|れば)/,
    nominal,
    'clause',
    '比较的基准在に之前，再核对变化方向。',
  ),
  '～一方で': attach(
    /一方で/,
    (t, a) => relative(t, a) && t.text !== 'の',
    'clause',
    '后面补充同一现象的另一面。',
  ),
  '～わけではない': attach(
    /わけ(?:では|じゃ)(?:ない|ありません|なかった)/,
    relative,
    'finite',
    '先划清わけ前的命题，否定的是整个断言。',
  ),
  '～に違いない': attach(
    /に(?:違い|ちがい)(?:ない|ありません|なかった)/,
    plainOrNoun,
    'finite',
    '这是说话人的确信，依据与事实仍需另外核对。',
  ),
  '～はずがない': attach(
    /はず(?:が|は)?(?:ない|ありません|なかった)/,
    relative,
    'finite',
    '按已有依据否定某种可能。',
  ),
  '～さえ～ば': minimumCondition,
  '～ば～ほど': proportion,
  '～ことはない': attach(
    /こと(?:は|も)?(?:ありません|ない)/,
    verbBase,
    'finite',
    '这里的こと接辞书形，可劝人不用特意这样做。',
  ),
  '～わけにはいかない': attach(
    /わけには(?:い|行)か(?:ない|なかった|ず)|わけには(?:い|行)きません/,
    baseOrNegative,
    'finite',
    '结合前后的责任或约束，判断说话人为何不能这样做。',
  ),
  '～に伴って': attach(
    /に(?:伴|ともな)(?:って|い|う)/,
    (t, a) => nominal(t, a) || verbBase(t, a),
    'clause',
    '先明确发生了哪项变化，再说明随之出现的影响。',
  ),
  '～に際して': attach(
    /に(?:際|さい)し(?:て)?/,
    (t, a) => nominal(t, a) || verbBase(t, a),
    'clause',
    '将正式事项作为说明或行动的时机。',
  ),
  '～次第': attach(
    /次第(?!で|だ|の|に|次)/,
    verbStem,
    'clause',
    '连用形后面接次第，说明条件具备后马上行动。',
  ),
  '～に応じて': attach(
    /に(?:応|おう)じ(?:て|た|、)/,
    nominal,
    'clause',
    '调整的依据在に前，核对后项具体改变了什么。',
  ),
  '～に限らず': attach(
    /に(?:限|かぎ)らず/,
    nominal,
    'clause',
    '在前项以外扩大范围，留意后项是否同属一类。',
  ),
  '～にもかかわらず': attach(
    /にも(?:かかわ|拘わ|関わ)らず/,
    plainOrNoun,
    'clause',
    '保留も，承认事实后引出意外结果。',
  ),
  '～とは限らない': attach(
    /とは(?:限|かぎ)ら(?:ない|なかった)|とは(?:限|かぎ)りません/,
    plainOrNoun,
    'finite',
    '否定推论一定成立，不表示反面一定成立。',
  ),
  '～からといって': attach(
    /からと(?:い|言)って/,
    ordinary,
    'clause',
    '先承认所给理由，再限制能由它推出的结论。',
  ),
  '～にすぎない': attach(
    /に(?:す|過)ぎ(?:ない|ません|なかった)/,
    plainOrNoun,
    'finite',
    '把数量或影响限定在较小的范围内。',
  ),
  '～に相違ない': attach(
    /に相違(?:ない|ありません|なかった)/,
    plainOrNoun,
    'finite',
    '郑重确认或推断。再检查证据是否允许这种把握程度。',
  ),
  '～かねます': attach(
    /かね(?:ます|る|ました|た)/,
    verbStem,
    'either',
    '以连用形接かねる，委婉表示难以照办。',
  ),
  '～かねない': attach(
    /かね(?:ない|ません|なかった)/,
    verbStem,
    'finite',
    '这里的否定外形反而表示风险有可能发生。',
  ),
  '～ものの': attach(
    /ものの/,
    (t, a) =>
      (ordinary(t) && t.pos !== 'copula') ||
      (t.text === 'な' && !!left(a, t.start, (x) => x.pos === 'na')) ||
      t.text === 'である',
    'clause',
    '承认前项已经成立，再说仍存在的限制。',
    (a, _t, end) =>
      !/^([一-龯々]{1,6})を/.test(a.text.slice(end)) || /(?:ない|ず|ません|まだ)/.test(a.text.slice(end)),
  ),
  '～ことなく': attach(/ことなく/, verbBase, 'clause', '否定前项动作，后项仍然发生。'),
  '～だけに': attach(
    /だけに/,
    (t, a) => ordinary(t) || (t.text === 'な' && !!left(a, t.start, (x) => x.pos === 'na')) || noun(t),
    'clause',
    '把先前条件与格外显著的感受或结果联系起来。',
    (a, t, end) =>
      !noun(t) ||
      /^、/.test(a.text.slice(end)) ||
      (partAfter(a, end).some((e) => e.pos === 'i' || e.pos === 'na') &&
        !partAfter(a, end).some((e) => transitive.has(e.lemma))),
  ),
  '～をめぐって': attach(
    /を(?:めぐ|巡)(?:って|る)/,
    nominal,
    'clause',
    '前面的名词是争论或交涉的焦点。',
    (a, t, end, m) =>
      !m.endsWith('巡って') ||
      (!observed(t, 'location') &&
        !partAfter(a, end).some((y) => /^(?:旅行|撮影|観光|参拝|帰る|歩く)$/.test(y.lemma))),
  ),
  '～あげく': attach(
    /(?:あげく|挙げ句|挙句)/,
    (t, a) => activeTa(t, a) || partitive(t, a),
    'clause',
    '以经历或反复尝试为前提，突出最后的结果。',
  ),
  '～に先立って': attach(
    /に(?:先立|さきだ)(?:って|ち|つ)/,
    (t, a) => nominal(t, a) || verbBase(t, a),
    'clause',
    '后说的准备工作应先于正式事项。',
  ),
  '～ざるを得ない': attach(
    /ざるを(?:得|え)(?:ない|なかった|ません|ず|なく)/,
    negativeStem,
    'either',
    '使用未然形，する应改为せ。强调别无选择。',
    (_a, t) => !(t.pos === 'suru' && t.text.endsWith('し')),
  ),
  '～ないことには': attach(
    /ことには/,
    (t) => isVerb(t) && t.form === 'negative',
    'clause',
    '前项是必要条件，通常与后面的否定或困难搭配。',
  ),
  '～どころか': attach(
    /どころか/,
    (t, a) => plainOrNoun(t, a) || (t.text === 'な' && !!left(a, t.start, (x) => x.pos === 'na')),
    'clause',
    '后项需要进一步超出预期，或退到更低的标准。',
  ),
  '～つつある': attach(
    /つつ(?:ある|あります|あった|ありました)/,
    verbStem,
    'finite',
    '连用形后接つつある，强调变化仍在进行中。',
  ),
  '～に越したことはない': attach(
    /に(?:越|こ)したことは(?:ない|ありません)/,
    plainOrNoun,
    'finite',
    '表达以某一选择为佳，不自动等于硬性要求。',
  ),
  '～以上は': attach(/以上は/, (t) => ordinary(t), 'clause', '把既定条件作为承担责任或作判断的前提。'),
  '～にほかならない': attach(
    /に(?:ほか|他)ならない|に(?:ほか|他)なりません/,
    (t, a) => nominal(t, a) || (t.text === 'から' && !!left(a, t.start, ordinary)),
    'finite',
    '明确强调前面的解释就是核心原因或本质。',
  ),
  '～に即して': attach(
    /に(?:即|そく)し(?:て|た|、)/,
    nominal,
    'clause',
    '将实际情况作为行动依据。核对与遵循规则的「則って」的区别。',
  ),
  '～をよそに': attach(
    /を(?:よそ|余所)に/,
    nominal,
    'clause',
    '把旁人的担心或期待作为背景，后项写当事人的行动。',
  ),
  '～いかんによって': attach(
    /(?:の)?(?:いかん|如何)によって(?:は)?/,
    nominal,
    'clause',
    '根据情况决定后续处理，带は时常引出某一种可能。',
  ),
  '～とあって': attach(/とあって(?!も)/, plainOrNoun, 'clause', '提到特殊情形后，说明它带来的现场反响。'),
  '～を余儀なくされる': attach(
    /を余儀なく(?:され|させ)(?:る|た|て|ます|ました)/,
    nominal,
    'either',
    '复核被迫改变的一方与造成压力的一方有没有写反。',
  ),
  '～ならでは': attach(
    /ならでは(?:だ|です|の)/,
    nominal,
    'either',
    '强调前面的对象所独有的价值。',
    (a, _t, end, m) => !m.endsWith('の') || !!right(a, end, nominal),
  ),
  '～ともなると': attach(
    /ともな(?:ると|れば)/,
    (t, a) => nominal(t, a) || verbBase(t, a),
    'clause',
    '强调条件到达某个阶段后出现的突出变化。',
  ),
  '～といえども': attach(
    /と(?:いえども|雖も)/,
    plainOrNoun,
    'clause',
    '把最可能成为例外的对象也纳入相同限制。',
  ),
  '～べく': attach(
    /べく/,
    verbBase,
    'clause',
    '辞书形或文语「す」后面接べく，交代随后行动的目的。',
    (a, t, end) =>
      t.text !== 'なる' ||
      (/^[にと]$/.test(a.text[t.start - 1] || '') && /^[、,]/.test(a.text.slice(end))),
  ),
  '～ないまでも': attach(
    /までも/,
    (t) => isVerb(t) && t.form === 'negative',
    'clause',
    'ない形后先放下较高要求，再交代至少要保留什么。',
  ),
  '～ずにはおかない': attach(
    /ずには(?:お|置)か(?:ない|なかった)|ずには(?:お|置)きません/,
    negativeStem,
    'finite',
    '未然形接ず，强调造成的影响或一定要做的决心。',
    (_a, t) => !(t.pos === 'suru' && t.text === 'し'),
  ),
  '～を禁じ得ない': attach(
    /を(?:禁じ|きんじ)(?:得|え)(?:ない|なかった|ません|ず)/,
    nominal,
    'either',
    '情感名词后接禁じ得ない，写说话人无法抑制的反应。',
  ),
  '～はおろか': attach(
    /はおろか/,
    nominal,
    'clause',
    '先提门槛较高的一项，再看后句是否连较低门槛也未达到。',
  ),
  '～にもまして': attach(
    /にも(?:ま|増)して/,
    (t, a) => nominal(t, a) || (t.text === 'か' && !!left(a, t.start, ordinary)),
    'clause',
    '将前项作为已有分量的比较基准，再突出后一项。',
  ),
  '～あっての': attach(
    /あっての/,
    nominal,
    'either',
    'あっての前是不可缺的条件，后面是由它支撑的事物。',
    (a, _t, end) =>
      !!right(a, end + (a.text[end] === '、' ? 1 : 0), nominal) ||
      /^(?:、)?(?:この|その|あの)/.test(a.text.slice(end)),
  ),
}
export const grammarTargets = Object.keys(course)
export function findConstruction(name: string, input: Analysis): Match {
  if (!Object.hasOwn(course, name)) return
  const hit = course[name](input)
  if (!hit) return
  // A label quoted as the subject of a lesson is mention, not use.
  const text = input.text
  for (const quoted of text.matchAll(
    /[「『"【(][^」』"】)]{1,96}[」』"】)](?=(?:は|を|という|の|が|と)?[^。]{0,10}(?:意味|文法|表現|使い方|練習|習った|学んだ))/gu,
  ))
    if (quoted.index < hit.start && hit.end <= quoted.index + quoted[0].length) return
  if (
    /^(?:[「『"【(])/.test(text) &&
    /[」』"】)](?:の意味|という|を使|は|を学|を習|が分か)/.test(text) &&
    /(?:語法|文法|意味|表現|言葉|例文|使い方|書き方|読み方|練習)/.test(text)
  )
    return
  if (/(?:～|~|…|＿|_{2,})/.test(hit.surface)) return
  return hit
}
