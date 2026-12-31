import { activityLabel } from '../lib/feedbackLabels'
import { useState } from 'react'
import { ArrowRight, Eye } from 'lucide-react'
import type { Grade } from 'ts-fsrs'
import { useApp } from '../lib/app'
import { dayLabel, wordId, type Word } from '../lib/course'
import { shuffle } from '../lib/exam'
import { catalog, useCabinet, useDuty, useIssue, useLesson, useMailbag } from '../lib/resources'
import { stop, useAudio } from '../lib/voice'
import { tapeKey, dutyKey, readDuty, verdict } from '../duty/record'
import { readRecord } from '../lib/domains'
import { hearingCredit } from './hearing'
import { Tape, type Recording } from './Tape'
import { glyphPrompt, cardPrompt, type Prompt as QuestionPrompt } from './prompts'
import { bundles } from '../advanced/vocabulary'
import { problem, kana } from '../advanced/practice'
import { echoAnswer } from '../adventure/readings'
import { reading } from '../postoffice/game'
import { ShortAgain, PairAgain } from '../edition/ReadAgain'
import { editionRoute, types } from './mastery'
import { reviewKnowledge, type PracticeRef } from './engine'
import type { KnowledgeNode, Origin } from './schema'

type Prompt = QuestionPrompt & { recording?: Recording }
export type ReviewResult = {
  right?: boolean
  answer: string
  why?: string
  missed: boolean
  assisted?: boolean
}
type Props = { item: PracticeRef; onResult: (result: ReviewResult) => void }

export function knowledgeResource(n?: KnowledgeNode) {
  const src = n?.origin
  switch (src?.source) {
    case 'office':
      return catalog.voice.mailbags[src.day - 1]?.path
    case 'typecase':
      return catalog.cabinets[src.day - 1]?.path
    case 'recall':
    case 'course':
      return catalog.directory[src.day - 1]?.path
    case 'duty':
      return catalog.voice.duties.find((d) => d.id === src.id)?.path
    case 'press':
      return catalog.press.find((d) => d.day === src.day)?.path
    case 'edition': {
      const id = n && editionRoute(n)?.split('/')[1]
      if (id?.startsWith('file-')) return catalog.features?.find((row) => 'file-' + row.id === id)?.path
      return id ? catalog.edition?.find((row) => row.id === id)?.path : undefined
    }
    case 'card':
    case 'advanced':
      return ''
  }
}

export function KnowledgeReceipt({
  result,
  onContinue,
}: {
  result: ReviewResult
  onContinue: () => void
}) {
  return (
    <article className="today-flash knowledge-drill stack">
      <h2>{result.right === false ? '再看一次答案' : result.right ? '答对了' : '已记录'}</h2>
      <p className="knowledge-answer" lang="ja">
        {result.answer}
      </p>
      {result.why && <p>{result.why}</p>}
      <small>
        {result.missed
          ? '已提前安排下次复习。'
          : result.assisted
            ? '本次用了提示，下次请独立作答。'
            : '已安排下次复习。'}
      </small>
      <button className="btn primary" onClick={onContinue}>
        继续 <ArrowRight />
      </button>
    </article>
  )
}

function Question({ q, item, onResult }: Props & { q: Prompt }) {
  const { p, confirm, locked } = useApp()
  const node = p.knowledge!.nodes[item.id]
  const playing = useAudio()
  const waiting = !!q.recording && (hearingCredit(node) === 'waiting' || playing === q.recording.key)
  const [revealed, reveal] = useState(false)
  const [value, type] = useState('')
  const [saving, setSaving] = useState(false)
  const [warning, warn] = useState('')
  const choices = q.choices
    ? shuffle(q.choices.length, item.reps * 919 + node.day + (p.created % 10009)).map(
        (i) => q.choices![i],
      )
    : []
  async function send(rating: Grade, objective = false) {
    if (locked || saving || waiting) return
    stop()
    setSaving(true)
    let changed = false,
      assisted = false
    const ok = await confirm((d) => {
      const old = d.knowledge?.nodes[item.id]
      assisted = !!old && hearingCredit(old) === 'assisted'
      changed = reviewKnowledge(d, item, rating, Date.now(), objective)
    })
    if (ok && changed)
      onResult({
        answer: q.answer,
        why: q.why,
        missed: rating === 1,
        assisted,
        right: objective ? rating === 3 : undefined,
      })
    else {
      warn(ok ? '记录已在另一页更新，请重新打开。' : '保存失败，请重试。')
      setSaving(false)
    }
  }
  function submit(answer: string) {
    if (!answer.trim() || revealed || !q.accepts) return
    void send(q.accepts(answer) ? 3 : 1, true)
  }
  return (
    <article className="today-flash knowledge-drill stack">
      <div className="today-byline">
        <span>{types[node.type]}</span>
        {dayLabel(node.day)}
      </div>
      <h2>{q.question}</h2>
      {q.recording && <Tape recording={q.recording} item={item} saving={saving} />}
      {waiting ? null : revealed ? (
        <>
          <p className="knowledge-answer" lang="ja">
            {activityLabel(q.answer)}
          </p>
          {q.why && <p>{q.why}</p>}
          <small>翻卡后只记自评，不计独立答对。</small>
          <div className="knowledge-grades">
            {(['忘记', '困难', '记住', '轻松'] as const).map((label, i) => (
              <button
                className="btn secondary"
                key={i}
                disabled={locked || saving}
                onClick={() => void send((i + 1) as Grade)}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          {choices.map((choice) => (
            <button
              className="btn secondary knowledge-option"
              lang="ja"
              disabled={locked || saving}
              onClick={() => submit(choice)}
              key={choice}
            >
              {activityLabel(choice)}
            </button>
          ))}
          {!choices.length && q.accepts && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                submit(value)
              }}
            >
              <input
                type="text"
                lang="ja"
                aria-label="写下答案"
                autoComplete="off"
                spellCheck={false}
                maxLength={64}
                placeholder="写下答案"
                value={value}
                onChange={(e) => type(e.currentTarget.value)}
              />
              <button className="btn primary" type="submit" disabled={!value.trim() || locked || saving}>
                核对答案
              </button>
            </form>
          )}
          {q.accepts ? (
            <button className="link" disabled={locked || saving} onClick={() => void send(1)}>
              记为忘记
            </button>
          ) : (
            <button className="btn primary" onClick={() => reveal(true)}>
              <Eye /> 看答案
            </button>
          )}
        </>
      )}
      {warning && <p role="alert">{warning}</p>}
    </article>
  )
}

function askWord(word: Word, others: string[] = []): Prompt {
  const written = /[\p{Script=Han}々]/u.test(word.term)
  const valid = [word.reading, ...others].map(reading)
  return {
    question: written ? '「' + word.term + '」怎么读？\n' + word.zh : '「' + word.term + '」是什么意思？',
    answer: word.reading + '（' + word.zh + '）',
    why: word.example,
    accepts: written ? (v) => valid.includes(reading(v)) : undefined,
  }
}

function Missing() {
  const { go } = useApp()
  return (
    <section className="today-paper stack">
      <p>未找到本题原文。</p>
      <button className="btn secondary" onClick={() => go('today')}>
        回到今日复习
      </button>
    </section>
  )
}
type From<T extends Origin['source']> = Props & { src: Extract<Origin, { source: T }> }
function Mail({ src, ...props }: From<'office'>) {
  const bag = useMailbag(src.day)
  const word = bag.words.find((w) => wordId(w).normalize('NFKC') === props.item.id.slice(5))
  return word ? <Question q={askWord(word)} {...props} /> : <Missing />
}
function Tray({ src, ...props }: From<'typecase'>) {
  const tray = useCabinet(src.day).trays[src.index]
  if (!tray) return <Missing />
  if (props.item.id.startsWith('kanji:')) {
    const q = glyphPrompt(tray, src.glyph)
    return q ? <Question {...props} q={q} /> : <Missing />
  }
  const glyph = tray.sorts.find((s) => s.glyph === src.glyph)
  return glyph ? <Question q={askWord(glyph.word, glyph.readings)} {...props} /> : <Missing />
}
function Press({ src, ...props }: From<'press'>) {
  const note = useIssue(src.day).notes[src.index]
  if (!note) return <Missing />
  const [question, answer, b, c, why] = note.proof
  return (
    <Question
      {...props}
      q={{ question, answer, why, choices: [answer, b, c], accepts: (t) => t === answer }}
    />
  )
}
function Lesson({ src, ...props }: From<'course' | 'recall'>) {
  const d = useLesson(src.day)
  if (src.source === 'recall') {
    const echo = (d.trip?.echoes ?? d.echoes)?.[src.index]
    if (!echo) return <Missing />
    return (
      <Question
        {...props}
        q={{
          question: activityLabel(echo.prompt) + '\n' + echo.line,
          answer: echo.accept[0],
          why: echo.why,
          choices: echo.distractors ? [echo.accept[0], ...echo.distractors] : undefined,
          accepts: (answer) => echoAnswer(echo, answer) !== undefined,
        }}
      />
    )
  }
  if (src.quiz) {
    const q = d.quiz[1]
    const answer = q.answers[0]
    return (
      <Question
        {...props}
        q={{
          question: [q.material, q.prompt].filter(Boolean).join('\n'),
          answer,
          why: q.why,
          choices: q.answers,
          accepts: (value) => value === answer,
        }}
      />
    )
  }
  const [answer, other, why] = d.criteria.contrast
  return (
    <Question
      {...props}
      q={{
        question: '哪一句表示「' + d.grammar.tag + '」？',
        choices: [answer, other],
        answer,
        why,
        accepts: (t) => t === answer,
      }}
    />
  )
}
function Duty({ src, path, ...props }: From<'duty'> & { path: string }) {
  const { p } = useApp()
  const q = useDuty(path)
  const state = readDuty(readRecord(p, dutyKey(src.id)), q)
  if (!state?.cards[src.index]?.first) return <Missing />
  const first = src.index === 0
  const part = first ? q.call : q.later
  const answer = first ? q.call.options[q.call.correct] : q.later.accept[0]
  return (
    <Question
      {...props}
      q={{
        question: first ? part.ask : part.ask + '\n' + q.later.line,
        answer,
        why: part.why,
        recording: { key: tapeKey(q.id, src.index), script: part.script },
        choices: first ? q.call.options : undefined,
        accepts: (value) => (first ? value === answer : verdict(q, 2, { text: value, proof: [] })),
      }}
    />
  )
}

export function KnowledgeDrill(props: Props) {
  const { p, go } = useApp()
  const node = p.knowledge?.nodes[props.item.id]
  const path = knowledgeResource(node)
  if (!node || path === undefined) return <Missing />
  const src = node.origin
  switch (src.source) {
    case 'office':
      return <Mail {...props} src={src} />
    case 'typecase':
      return <Tray {...props} src={src} />
    case 'course':
    case 'recall':
      return <Lesson {...props} src={src} />
    case 'press':
      return <Press {...props} src={src} />
    case 'duty':
      return <Duty {...props} src={src} path={path} />
    case 'advanced': {
      const w = bundles.find((b) => b.day === src.day)?.terms.find((word) => word.term === src.term)
      if (!w) return <Missing />
      const q = problem(w, src.reading)
      return (
        <Question
          {...props}
          q={{
            question: q.sentence,
            answer: q.answer,
            why: w.zh + '\n' + w.example,
            choices: src.reading ? undefined : [w.term, ...w.alternatives],
            accepts: (value) => (src.reading ? kana(value) : value) === q.answer,
          }}
        />
      )
    }
    case 'edition': {
      const route = editionRoute(node)
      if (!route) return <Missing />
      if (node.type === 'reading') {
        const [, id, part] = route.split('/')
        if (id.startsWith('file-') && /^q[0-2]$/.test(part) && path)
          return (
            <PairAgain key={props.item.id} id={Number(id.slice(5))} index={Number(part[1])} {...props} />
          )
        if (part === 'read' && path) return <ShortAgain key={props.item.id} id={id} {...props} />
        return <Missing />
      }
      return (
        <article className="today-flash stack">
          <h2>第二季{types[node.type]}复习</h2>
          <p>{node.type === 'listening' ? '查看听力原文和首次作答。' : '先答题，再看校注。'}</p>
          <button className="btn primary" onClick={() => go(route)}>
            {node.type === 'listening' ? '查看原稿' : '开始练习'} <ArrowRight />
          </button>
        </article>
      )
    }
    case 'card': {
      const c = Object.hasOwn(p.cards, src.id) ? p.cards[src.id] : undefined
      if (!c) return <Missing />
      return <Question {...props} q={cardPrompt(c)} />
    }
  }
}
