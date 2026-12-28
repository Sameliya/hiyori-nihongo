import type { Course, Word } from './course'
import { compareText, kanaOf, normalize } from './japanese'
import { analyze, content, negative, ordinary, noun, isVerb, type Analysis } from './morphology/lex'
import { findConstruction } from './morphology/grammar'
import { includesLexeme, lexicalKeys, reviewSentence, toSentences } from './morphology/editing'

export type Output = '造句' | '翻译' | '作文' | '复述'

export function hasGrammar(d: Course, line: string) {
  return toSentences(line.normalize('NFKC')).some((s) => !!findConstruction(d.grammar.name, analyze(s)))
}
const letters = (s: string) => (s.match(/[ぁ-ゖァ-ヺー一-龯々]/gu) || []).length
export function minimum(d: Course, type: Output) {
  const ix = d.day <= 15 ? 0 : d.day <= 35 ? 1 : d.day <= 60 ? 2 : d.day <= 85 ? 3 : 4
  return {
    作文: [15, 38, 65, 100, 140],
    造句: [4, 7, 9, 13, 16],
    复述: [4, 7, 12, 18, 22],
    翻译: [3, 5, 7, 9, 12],
  }[type][ix]
}
function roleHint(a: Analysis) {
  const final = a.tokens.findLast((t) => ordinary(t) || t.form === 'polite' || t.form === 'politePast')
  const roles = a.tokens.flatMap((t, i) => {
    const head = a.tokens[i - 1]
    return noun(head) &&
      t.pos === 'particle' &&
      /^(?:を|が|は|へ|で|に)$/.test(t.text) &&
      (!final || t.end <= final.start)
      ? [{ head, t }]
      : []
  })
  if (/「[^」]+」(?:と|とする)/.test(a.text))
    return '引号里是谁的话？把引语保留到句尾，再确认「と」后面是谁的判断。'
  if (/(?:とは|という|そうだ|と聞)/.test(a.text))
    return '复核信息来源。引语、推测和自己的判断是否已经分开？'
  if (/(?:しかし|一方|だが|のに|ものの)/.test(a.text))
    return '读到转折时，确认两边的主语、时态和比较标准。'
  if (a.tokens.some((t, i) => t.text === 'ので' || (t.text === 'から' && ordinary(a.tokens[i - 1]))))
    return '把理由与结果分开读。哪一层是事实，哪一层是说话人的判断？'
  const link = roles.at(-1)
  if (link && final) {
    const focus = '「' + link.head.text + link.t.text + '」'
    if (link.t.text === 'を' && isVerb(final))
      return focus + '和「' + final.text + '」连读。这里是动作的对象，还是移动经过的地点？'
    if (link.t.text === 'が') return focus + '提出了主语。检查它和后面的「' + final.text + '」是否对应。'
    if (link.t.text === 'は')
      return focus + '提出话题。用「' + final.text + '」收尾时，时态与场合是否合适？'
    if (link.t.text === 'に')
      return '检查' + focus + '指向的是时间、地点还是接受动作的人。再确认「' + final.text + '」的方向。'
    if (link.t.text === 'で')
      return focus + '可以提示活动地点或手段。对照语境再确认「' + final.text + '」发生在哪里。'
    return focus + '提示方向。检查后面的「' + final.text + '」与移动方向是否一致。'
  }
  return '对照参考表达，检查人物、动作方向和语气是否符合场景。'
}
function sentenceDetail(d: Course, line: string, a: Analysis, signature: boolean) {
  const proof = signature ? undefined : findConstruction(d.grammar.name, a)
  const review = signature
    ? { notes: [], edited: line, register: 'unknown' as const }
    : reviewSentence(a, line)
  const highlight = signature
    ? '信末可以单独署名，姓名后不必再加句号。'
    : proof
      ? '找到「' + proof.surface + '」。' + proof.basis
      : roleHint(a)
  return { sentence: line, ...review, tag: !!proof, proof, highlight }
}
function targetText(d: Course, type: Output) {
  if (type === '作文') return [d.essay[2], d.essay[1]]
  if (type === '造句') return [d.grammar.example, d.grammar.contrast]
  if (type === '翻译') return [d.translation[1], d.translation[2]]
  return [d.speak[1], d.speak[0]]
}
const kanaGrid =
  /^(?:[あかさたなはまやらわ]行)?(?:あいうえお|かきくけこ|さしすせそ|たちつてと|なにぬねの|はひふへほ|まみむめも|やゆよ|らりるれろ|わをん)+$/
function polarity(a: Analysis) {
  const last = a.tokens.findLast((t) => t.pos !== 'punct' && t.pos !== 'particle')
  return (
    !!last &&
    (negative(last) || /(?:じゃ|では)?ない(?:です)?[よねか]?|ません(?:でした)?[よねか]?/.test(last.text))
  )
}
function translationClues(reference: Analysis, lines: Analysis[]) {
  const common = new Set<string>()
  for (const line of lines) {
    const student = lexicalKeys(line)
    for (const token of reference.tokens) {
      if (
        !content(token) ||
        token.pos === 'pronoun' ||
        token.pos === 'suffix' ||
        token.pos === 'number' ||
        /^(?:する|いる|ある|なる|できる|ない|こと|もの|くる)$/.test(token.lemma)
      )
        continue
      if (student.has(token.lemma) || student.has(token.text)) common.add(token.text)
    }
  }
  return [...common].slice(0, 6)
}
function otherTaskRequirements(d: Course, lines: Analysis[], input: string) {
  const warnings: string[] = []
  const has = (target: string) => lines.some((a) => !!findConstruction(target, a))
  const [task, guidance] = d.essay
  if (/至少用一次てあります/.test(guidance) && !has('～てある'))
    warnings.push('请用一次「てあります」说明人为布置后留下的状态。')
  if (/用ば讲限制/.test(guidance) && (!has('～ば') || !has('～なら')))
    warnings.push('用「ば」写限制，用「なら」写只观摩的情况。')
  if (/「ないまでも」/.test(guidance) && !has('～ないまでも'))
    warnings.push('用「ないまでも」让步后，补上最低限度要保留的证据。')
  if (/旁注/.test(task) && !/注|欄外|「[^」]+」/.test(input))
    warnings.push('试写一条可放在页边的旁注。区分听得到的声音和编辑者的推测。')
  if (/两种不同方向/.test(task) && lines.filter((a) => !!findConstruction('～どころか', a)).length < 2)
    warnings.push('请分开写两处「どころか」。一处表现不及预期，一处写超出预期的收获。')
  if (/あっての/.test(task) && !has('～あっての'))
    warnings.push('结业回信需要「名词＋あっての＋名词」，用它指出对话成立的前提。')
  if (/中任选一/.test(task) && !['～ないまでも', '～といえども', '～にもまして'].some(has))
    warnings.push(
      '还须从「ないまでも」「といえども」「にもまして」中任选一项，分别可以表达最低要求、让步或程度比较。',
    )
  return warnings
}
// Rubric fragments include intentionally short stems, so keep them distinct
// from morphological claims. An observed phrase is only evidence for self-review.
function goalSignals(d: Course, type: Output, lines: Analysis[]) {
  const goals = type === '复述' ? d.criteria.speech : type === '作文' ? d.criteria.writing : []
  const prepared = lines.map((a) => ({ a, value: normalize(a.text) }))
  return goals.map(({ title, signals }) => {
    for (const signal of signals) {
      const cue = normalize(signal)
      if (!cue) continue
      for (const { a, value } of prepared) {
        if (value.indexOf(cue) < 0) continue
        const offset = a.text.indexOf(signal)
        if (cue.length === 1 && offset >= 0 && !a.edges.has(offset) && !a.edges.has(offset + 1)) continue
        const end = offset + signal.length
        const tail =
          offset < 0
            ? undefined
            : a.tokens.find((t) => t.start < end && t.end >= end && t.pos !== 'punct')
        const match = tail && tail.end - offset <= 24 ? a.text.slice(offset, tail.end) : signal
        return { title, match }
      }
    }
    return { title, match: undefined }
  })
}

export function correctOutput(d: Course, type: Output, raw: string, required?: Word) {
  const input = raw.trim().normalize('NFKC')
  const sentences = toSentences(input)
  const letter = type === '作文' && /回信|来信|信件|邮件|书信|一封信/.test(d.essay[0])
  const [target, guidance] = targetText(d, type)
  const size = letters(input),
    limit = Math.min(minimum(d, type), letters(target))
  const sample = sentences.slice(0, 100)
  const lines = sample.map((s) => analyze(/[一-龯ぁ-ゖァ-ヺ]/.test(s) ? s : ''))
  const details = sample.map((s, i) =>
    sentenceDetail(
      d,
      s,
      lines[i],
      letter && i > 0 && i === sentences.length - 1 && /^[一-龯々]{1,5}(?:より)?$/.test(s),
    ),
  )
  const enough = size >= limit
  const typedJapanese =
    /[ぁ-ゖァ-ヺ]/.test(input) &&
    size >= Math.max(2, Math.min(4, limit)) &&
    size / Math.max(input.length, 1) > 0.4
  const unique = new Set(sentences.map(normalize))
  const repetitive = sentences.length > 2 && unique.size < sentences.length * 0.6
  const structure =
    type === '造句' ? details.some((v) => v.tag) : type === '作文' ? sentences.length >= 2 : true
  const matching = type === '翻译' ? compareText(input, target) : undefined
  const reference = type === '翻译' ? analyze(target) : undefined
  const transfer = reference ? translationClues(reference, lines) : []
  const copy =
    !!input && (normalize(input) === normalize(target) || normalize(input) === normalize(kanaOf(target)))
  const evidence = goalSignals(d, type, lines)
  const incomplete = evidence.length > 0 && evidence.filter((e) => e.match).length < 2
  const targetForms: string[] = []
  if (type === '造句' && required && !includesLexeme(lines, required.term, required.reading))
    targetForms.push(
      '还没找到指定词「' +
        required.term +
        '」或它的活用形式。' +
        required.zh +
        '。试着替换例句中的人物或情境。',
    )
  if (kanaGrid.test(normalize(input)))
    targetForms.push('这像一行按顺序排列的假名。请结合情境，说清人物和动作。')
  if (type === '复述' && d.day === 1) {
    if (!/おはよう|はじめまして|初めまして/.test(input))
      targetForms.push('问早或向初次见面的人打招呼，例如「おはようございます」。')
    if (!/です|と申|ともう/.test(input)) targetForms.push('请补充姓名或身份，用「～です」收束。')
  }
  if (
    reference &&
    !copy &&
    lines.length &&
    !/ずには|ざるを|にすぎ|ばかり|限らな|わけに|までも|なくも|ないことは|なくては|ないと|ずじまい|にほか|わけでは|なければ|かね/.test(
      input + target,
    ) &&
    polarity(lines.at(-1)!) !== polarity(reference)
  )
    targetForms.push(
      '检查肯定与否定。参考句和作答的句尾方向不同，尤其留意「ではありません」「ない」「ません」。',
    )
  if (type === '作文') targetForms.push(...otherTaskRequirements(d, lines, input))
  const styleMix =
    details.some((x) => x.register === 'plain') && details.some((x) => x.register === 'polite')
  const problems = details.reduce((n, x) => n + x.notes.length, 0)
  const warnings = [...targetForms]
  if (incomplete) warnings.push('还有任务要点没核对。看看是否漏写了，或用了另一种说法。')
  if (!typedJapanese) warnings.push('请用日语写出完整意思，可以先用平假名。')
  if (!enough)
    warnings.push('已写 ' + size + ' 个日文字符，建议至少 ' + limit + ' 个。试着补充一个具体细节。')
  if (!structure)
    warnings.push(
      type === '造句'
        ? '还没定位到完整的「' + d.grammar.name + '」。' + d.grammar.connect
        : '尝试分成两句或更多，让读者看清前后关系。',
    )
  if (styleMix) warnings.push('敬体和简体在不同句末交替。如无引用或角色变化，请统一文体。')
  if (repetitive) warnings.push('多句内容重复。换一个角度补充例子或结果。')
  if (type === '翻译' && !copy && !transfer.length)
    warnings.push('没有找到参考译文中的词形。先核对谁做了什么、做没做，再看看是否用了同义表达。')
  if (details.length < sentences.length) warnings.push('已逐句检查前 100 句，后续请分段提交。')
  const mechanical =
    typedJapanese &&
    enough &&
    structure &&
    !targetForms.length &&
    !repetitive &&
    !problems &&
    !styleMix &&
    sentences.length <= 100
  const ready = mechanical && !incomplete && (type !== '翻译' || copy || !!transfer.length)
  const metrics = [
    ['日语表记', typedJapanese && !repetitive],
    ['建议长度', enough],
    [
      type === '造句'
        ? '目标结构'
        : type === '作文'
          ? '篇章任务'
          : type === '翻译'
            ? '关键信息'
            : '复述要点',
      structure && !incomplete && !targetForms.length && (type !== '翻译' || copy || !!transfer.length),
    ],
    ['逐句提示', typedJapanese && !problems && !styleMix],
  ] as const
  return {
    type,
    // 'passed' is the historical content-audit contract for formal evidence only.
    passed: ready,
    form: ready ? ('ready' as const) : ('revise' as const),
    semantics: 'unverified' as const,
    allowSelf:
      mechanical && !ready && type !== '造句' && (type === '翻译' || evidence.some((e) => e.match)),
    evidence,
    size,
    limit,
    typedJapanese,
    details,
    target,
    guidance,
    matching,
    transfer,
    warnings,
    metrics,
    copy,
    structure,
    mechanical,
  }
}
