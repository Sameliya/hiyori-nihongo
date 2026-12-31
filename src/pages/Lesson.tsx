import { feedbackLabel, activityLabel } from '../lib/feedbackLabels'
import { readRecord } from '../lib/domains'
import { quizItem, wasCorrected, selection, selectAnswer, retryAnswer } from '../records/answers'
import { Breakdown } from './Breakdown'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  Flag,
  Globe2,
  Headphones,
  Languages,
  ListChecks,
  Mail,
  MapPin,
  MessageCircle,
  Mic,
  NotebookPen,
  Paperclip,
  PenLine,
  Repeat1,
  ScrollText,
  Settings2,
  MessageCircleQuestion,
  Volume2,
  Waypoints,
} from 'lucide-react'
import { region, type Course, wordId } from '../lib/course'
import { currentStop } from '../adventure/route'
import { letterPath } from '../story/chapters'
import { StationSteps } from '../station/Steps'
import { stationProgress } from '../station/progress'
import {
  chapterLabel,
  stationLabel,
  stationTitle,
  taskLabel,
  lessonHeadings,
} from '../station/terminology'
import { useLesson, directory as lessons } from '../lib/resources'
import { cx, dayPath, useApp } from '../lib/app'
import {
  addCourse,
  dayDone,
  enqueue,
  fix,
  finishStep,
  grammarCue,
  logEvent,
  mistake,
  plan,
  reconcileQuestion,
  stepNames,
} from '../lib/profile'
import { questionError } from '../lib/seats'
import { shuffle } from '../lib/exam'
import { stop, play, useAudio } from '../lib/voice'
import { Japanese, WordCard, RubyToggle, TeachingText, SavedToggle } from '../ui/Japanese'
import { CloseReading } from '../ui/CloseReading'
import { clueKey, submitted } from '../lib/closeReading'
import { QuestionCard } from '../ui/Question'
import { AudioSequence } from '../ui/AudioSequence'
import { AudioButton, LessonReadings } from '../ui/AudioButton'
import { Dictation, OutputTask, mark } from '../ui/Output'
import { Recorder, Speed } from '../ui/VoiceLab'
import { useServices } from '../services/api'
import { notify } from '../lib/storage'
import './lesson.css'

type PartProps = { d: Course; next: () => void; task?: string }
function usePosition(d: Course, sub: string, size: number, fallback = 0) {
  const { p, draft } = useApp()
  const key = 'position:' + d.day + ':' + sub
  const n = Number(p.drafts[key] ?? fallback)
  return [
    Number.isInteger(n) && n >= 0 && n < size ? n : 0,
    (value: number) => draft(key, String(value)),
  ] as const
}
export function GrammarBlock({ d, compact = false }: { d: Course; compact?: boolean }) {
  const { save, p, go } = useApp()
  const g = d.grammar,
    cue = grammarCue(d)
  const seen = !!p.items[cue.id]
  const [shadow, setShadow] = useState(false)
  const contrast = (
    <>
      <p>
        {!compact && <span className="badge">易混用法</span>}{' '}
        <TeachingText text={g.contrast} day={d.day} />
      </p>
      <GrammarContrast key={d.day} d={d} />
      {d.day >= 61 && (
        <button className="link" onClick={() => go('press/' + d.day)}>
          去小报校对三句 <ArrowRight />
        </button>
      )}
    </>
  )
  const example = (
    <div className={compact ? 'learn-example' : 'soft'}>
      <div className="row split">
        <Japanese text={g.example} day={d.day} />
        <AudioButton icon text={g.example} label="听例句" speed={p.speed} />
      </div>
      <div className="row split wrap">
        <p className="muted">{g.zh}</p>
        {compact && (
          <button
            className="link"
            aria-expanded={shadow}
            onClick={() => {
              stop()
              setShadow(!shadow)
            }}
          >
            <Mic />
            {shadow ? '收起跟读' : '跟读这句'}
          </button>
        )}
      </div>
      {compact && shadow && <Recorder bundled standard={g.example} />}
    </div>
  )
  return (
    <div className="grammar-block stack">
      <div className="row split wrap">
        <div>
          <span className="eyebrow">{lessonHeadings[g.tag] ?? g.tag}</span>
          <h2 lang="ja">
            <TeachingText text={g.name} day={d.day} />
          </h2>
        </div>
        <button className="link" disabled={seen} onClick={() => save({ ...cue, kind: '语法' }, cue)}>
          <Bookmark />
          {seen ? '已收藏' : '收藏语法'}
        </button>
      </div>
      {compact && example}
      <p>
        <TeachingText text={g.meaning} day={d.day} />
      </p>
      <div className="connection">
        <b>接续</b>
        <p>
          <TeachingText text={g.connect} day={d.day} />
        </p>
      </div>
      {!compact && example}
      {compact ? (
        <details className="learn-fold">
          <summary>
            易混用法 <ChevronDown />
          </summary>
          {contrast}
        </details>
      ) : (
        contrast
      )}
    </div>
  )
}
function GrammarContrast({ d }: { d: Course }) {
  const { p, commit, go } = useApp()
  const [active, setActive] = useState(false)
  const [choice, answer] = useState(-1)
  const key = 'contrast:' + d.day
  const options = d.criteria.contrast.slice(0, 2)
  const order = shuffle(2, d.day + (p.created % 1000000))
  const prompt = '哪一句用「' + d.grammar.name + '」来表达“' + d.grammar.tag + '”？'
  const why = d.criteria.contrast[2]
  function check(i: number) {
    answer(i)
    commit((s) => {
      enqueue(s, grammarCue(d))
      logEvent(s, key, '语法', i === 0, 6, d.day)
      if (i === 0) fix(s, key)
      else
        mistake(s, {
          id: key,
          day: d.day,
          skill: '语法',
          prompt,
          answer: options[0],
          given: options[i],
          why,
          options,
        })
    })
  }
  return (
    <div className="contrast">
      <button className="link" onClick={() => setActive(!active)} aria-expanded={active}>
        <Waypoints />
        选一句试试 {active ? <ChevronUp /> : <ChevronDown />}
      </button>
      {active && (
        <div className="stack short">
          <b>{prompt}</b>
          <div className="answer-grid contrast-options">
            {order.map((i, j) => (
              <button
                className={cx(
                  'answer',
                  choice >= 0 && i === 0 && 'correct',
                  choice === i && i !== 0 && 'incorrect',
                )}
                key={i}
                onClick={() => check(i)}
                disabled={choice >= 0}
              >
                <b>{j === 0 ? 'A' : 'B'}</b>
                <Japanese text={options[i]} interactive={false} day={d.day} />
              </button>
            ))}
          </div>
          {choice >= 0 && (
            <div className={cx('feedback contrast-feedback', choice === 0 ? 'ok' : 'warn')}>
              <strong>
                {choice === 0 ? '答对了' : '再看两句的区别'}（答案 {order.indexOf(0) === 0 ? 'A' : 'B'}）
              </strong>
              <p>
                <TeachingText text={why} day={d.day} />
              </p>
              <div className="row wrap">
                <button className="link" onClick={() => answer(-1)}>
                  再选一次
                </button>
                <button className="link" onClick={() => go(dayPath(d.day, 4) + '/sentence')}>
                  去造句 <ArrowRight />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
function Core({ d }: PartProps) {
  const { p, go, confirm, commit, locked } = useApp()
  const [examples, setExamples] = useState(false)
  const [all, setAll] = useState(false)
  const [entered, setEntered] = useState(false)
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)
  const live = useRef(false)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  const status = stationProgress(p, d.day)
  const needed = new Set(d.station?.words ?? d.words.slice(0, 6).map((w) => w.term))
  const core = d.words.filter((w) => needed.has(w.term))
  const extra = d.words.filter((w) => !needed.has(w.term))
  const inDeck =
    !!p.cards['grammar:' + d.day] &&
    !!p.cards['kanji:' + d.kanji[0] + ':' + d.day] &&
    d.words.every((w) => p.cards['word:' + wordId(w)])
  const target =
    status.needsKana || status.learned ? status.nextLabel : status.practiced ? '开始小测' : '开始委托'
  async function complete(listening = false) {
    if (locked || pending.current) return
    pending.current = true
    setSaving(true)
    stop()
    const origin = location.hash
    try {
      let route = ''
      const ok = await confirm((s) => {
        if (s.created !== p.created) return
        const before = stationProgress(s, d.day)
        if (before.needsKana) {
          route = before.nextPath
          return
        }
        if (!before.learned) {
          finishStep(s, d, '新知')
          logEvent(s, 'core:' + d.day, '语法', true, 8, d.day)
        }
        const now = stationProgress(s, d.day)
        route = listening ? dayPath(d.day, 1) : now.nextPath
      })
      // A slow write must not pull the learner out of a different screen.
      if (!live.current || location.hash !== origin || !ok) return
      if (!route) notify('进度有更新，请核对本站记录。')
      else go(route)
    } finally {
      pending.current = false
      if (live.current) setSaving(false)
    }
  }
  return (
    <div className="stack lesson-notes">
      <section className="paper pad">
        <GrammarBlock d={d} compact />
      </section>
      <section className="paper pad stack learn-words">
        <div className="row split wrap">
          <h2>
            本站词语 <small className="muted">（{core.length} 个）</small>
          </h2>
          <div className="row">
            <RubyToggle />
            <button className="chip" aria-pressed={examples} onClick={() => setExamples(!examples)}>
              {examples ? '收起例句' : '看例句'}
            </button>
          </div>
        </div>
        <div className={cx('word-list', 'learn-list', !examples && 'brief-words')}>
          {core.map((w) => (
            <WordCard key={wordId(w)} w={w} details={examples} />
          ))}
        </div>
        <button className="link learn-expand" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? '收起其余词语和汉字' : '展开其余 ' + extra.length + ' 个词和汉字'}
          {all ? <ChevronUp /> : <ChevronDown />}
        </button>
        {all && (
          <div className="learn-extra stack">
            <div className="kanji">
              <b lang="ja">
                <TeachingText text={d.kanji[0]} day={d.day} />
              </b>
              <p>
                <TeachingText text={d.kanji[1]} day={d.day} />
              </p>
            </div>
            <div className="word-list">
              {extra.map((w) => (
                <WordCard key={wordId(w)} w={w} />
              ))}
            </div>
            <button
              className="btn secondary"
              disabled={inDeck || locked}
              onClick={() => {
                if (commit((s) => addCourse(s, d))) notify('本站词语、汉字和语法已加入复习。')
              }}
            >
              {inDeck ? '全部已加入复习' : '全部加入复习'}
            </button>
          </div>
        )}
      </section>
      <div className="learn-forward">
        <div>
          <small className="muted">
            {status.practiced ? (status.passed ? '本站已完成' : '委托已完成') : '接下来'}
          </small>
          <strong>
            {status.needsKana
              ? '拼一拼常用语'
              : status.practiced
                ? status.passed
                  ? '本站记录'
                  : '三道情境题'
                : taskLabel(d.day)}
          </strong>
        </div>
        <button
          className="btn primary learn-continue"
          disabled={saving || locked}
          onClick={() => void complete()}
        >
          {saving ? '保存中…' : target}
          <ArrowRight />
        </button>
      </div>
      <details className="learn-fold lesson-practice">
        <summary>
          <span>
            加练 <small>听说读写</small>
          </span>
          <ChevronDown />
        </summary>
        {!status.learned && !status.needsKana && (
          <button
            className="btn secondary"
            disabled={saving || locked}
            onClick={() => void complete(true)}
          >
            学完词句，练听写 <Headphones />
          </button>
        )}
        <PracticeMenu d={d} idx={0} />
        <div className="lesson-question">
          <p>
            <TeachingText text={d.goal} day={d.day} />
          </p>
          <p>
            <TeachingText text={d.warm} day={d.day} />
          </p>
          <details className="learn-fold">
            <summary>
              看提示 <ChevronDown />
            </summary>
            <p>
              <TeachingText text={d.recall} day={d.day} />
            </p>
          </details>
        </div>
        <button className="link" aria-expanded={entered} onClick={() => setEntered(!entered)}>
          <PenLine />
          {entered ? '收起默写' : '默写一个词'}
        </button>
        {entered && <Dictation d={d} word={core[d.day % core.length]} onPass={() => setEntered(false)} />}
      </details>
      <LocalNote d={d} />
    </div>
  )
}
function Listening({ d, next }: PartProps) {
  const { p } = useApp()
  const [show, setShow] = useState(false),
    [zh, setZh] = useState(false),
    [loop, setLoop] = useState(false)
  const [index, setIndex] = usePosition(d, 'line', d.listen.length)
  const [exercise, setExercise] = usePosition(d, 'listenExercise', 2)
  const line = d.listen[index]
  const audio = useAudio()
  function playLine(jp: string, repeat = loop) {
    return play(jp, { speed: p.speed, loop: repeat, speech: {} })
  }
  function move(i: number) {
    stop()
    setIndex(i)
    setShow(false)
    setZh(false)
  }
  useEffect(() => () => stop(), [])
  return (
    <div className="stack">
      <section className="paper pad stack">
        <div className="row split wrap">
          <h2>听对话</h2>
          <Speed />
        </div>
        <div className="listening row split wrap">
          <div className="row">
            <button
              className="icon"
              disabled={!index}
              aria-label="上一句"
              onClick={() => move(index - 1)}
            >
              <ChevronLeft />
            </button>
            <button
              className="listen-main"
              aria-label={audio === line.jp ? '停止单句' : '播放单句'}
              onClick={() => (audio === line.jp ? stop() : void playLine(line.jp))}
            >
              <Volume2 />
              {audio === line.jp ? '停止单句' : '播放单句'}
            </button>
            <button
              className="icon"
              disabled={index === d.listen.length - 1}
              aria-label="下一句"
              onClick={() => move(index + 1)}
            >
              <ChevronRight />
            </button>
          </div>
          <button
            className="chip"
            aria-pressed={loop}
            onClick={() => {
              setLoop(!loop)
              if (audio === line.jp) void playLine(line.jp, !loop)
            }}
          >
            <Repeat1 />
            单句循环
          </button>
        </div>
        <div className="row wrap wrap-tools">
          <AudioSequence lines={d.listen.map((t) => t.jp)} label="整段播放" rate={p.speed} />
          <button className="chip" aria-pressed={!show} onClick={() => setShow(!show)}>
            {!show ? <EyeOff /> : <Eye />}
            {show ? '收起原文' : '显示原文'}
          </button>
          <button className="chip" aria-pressed={zh} onClick={() => setZh(!zh)}>
            <Languages />
            {zh ? '隐藏译文' : '显示译文'}
          </button>
        </div>
        <div className="dialogue">
          {d.listen.map(({ jp, zh: cn }, i) => (
            <div className={cx('utterance', i === index && 'chosen')} key={i}>
              <button
                aria-label={
                  (i % 2 ? 'B' : 'A') + String(i + 1).padStart(2, '0') + ' 选择第 ' + (i + 1) + ' 句'
                }
                onClick={() => {
                  stop()
                  setIndex(i)
                  void playLine(jp)
                }}
              >
                {i % 2 ? 'B' : 'A'}
                <small>{String(i + 1).padStart(2, '0')}</small>
              </button>
              <div>
                {show ? (
                  <Japanese text={jp} />
                ) : (
                  <button
                    className="mask-wave"
                    aria-label={'盲听第 ' + (i + 1) + ' 句'}
                    onClick={() => {
                      setIndex(i)
                      void playLine(jp)
                    }}
                  >
                    {[...jp].slice(0, 32).map((c, n) => (
                      <i key={n} style={{ height: 6 + (c.charCodeAt(0) % 19) }} />
                    ))}
                  </button>
                )}
                {zh && <p className="muted">{cn}</p>}
              </div>
            </div>
          ))}
        </div>
      </section>
      <article className="paper pad stack">
        <h2>听写（第 {index + 1} 句）</h2>
        <div className="segments">
          <button aria-pressed={!exercise} onClick={() => setExercise(0)}>
            整句听写
          </button>
          <button aria-pressed={!!exercise} onClick={() => setExercise(1)}>
            听写填空
          </button>
        </div>
        <Dictation
          d={d}
          key={index + '-' + exercise}
          line={index}
          gap={!!exercise}
          onPass={exercise ? () => setExercise(0) : next}
        />
        <p className="small muted">整句听写或填空，答对一项即可。</p>
      </article>
    </div>
  )
}
function Speaking({ d, next }: PartProps) {
  const { open, commit, p } = useApp()
  const [model, setModel] = useState(false)
  const [mode, setMode] = usePosition(d, 'speak', 3)
  const listened = !!p.steps[d.day]?.includes('录音自查')
  const sample = mode === 0 ? d.speak[1] : mode === 1 ? d.grammar.example : d.listen[0].jp
  return (
    <div className="stack">
      <article className="paper pad stack">
        <div>
          <h2>跟读</h2>
        </div>
        <div className="segments">
          {['影子跟读', '句型替换', '角色对话'].map((t, i) => (
            <button
              key={i}
              aria-pressed={mode === i}
              onClick={() => {
                stop()
                setMode(i)
                setModel(false)
              }}
            >
              {t}
            </button>
          ))}
        </div>
        {mode === 0 ? (
          <p>
            先听一句，再慢半拍跟读。
            <TeachingText text={activityLabel(d.speak[0])} day={d.day} />
          </p>
        ) : mode === 1 ? (
          <p>
            保持「
            <TeachingText text={d.grammar.name} day={d.day} />
            」的结构，替换一个人、地点或动作。
            <TeachingText text={d.grammar.connect} day={d.day} />
          </p>
        ) : (
          <div className="soft">
            <p>
              <TeachingText text={activityLabel(d.speak[0])} day={d.day} />
            </p>
            <button className="link" onClick={() => open('伴学', '对话', d.speak[0], d.day)}>
              <MessageCircle />
              开始对话
            </button>
          </div>
        )}
        <button className="link back" onClick={() => setModel(!model)}>
          {model ? '收起范读原文' : '看范读原文'}
          <ChevronDown />
        </button>
        {model && <Japanese text={sample} />}
        <Recorder
          bundled
          key={mode}
          standard={sample}
          onListen={() => commit((s) => mark(s, d.day, '录音自查'))}
        />
        <ShadowChecklist d={d} mode={mode} />
        {listened && (
          <div className="soft stack">
            <p>听听句尾有没有拖长。促音和长音要各留一拍。</p>
            <button
              className="btn primary back"
              onClick={() => {
                commit((s) => {
                  finishStep(s, d, '口语')
                  logEvent(s, 'shadow:' + d.day, '口语', true, 10, d.day)
                })
                next()
              }}
            >
              已核对，继续 <ArrowRight />
            </button>
          </div>
        )}
      </article>
      <article className="paper pad stack">
        <h2>复述</h2>
        <p className="muted">用自己的话复述，再写下来。录音自查和文字复述任选一项。</p>
        <OutputTask d={d} type="复述" next={next} />
      </article>
    </div>
  )
}
function ShadowChecklist({ d, mode }: { d: Course; mode: number }) {
  const { p, draft } = useApp()
  const key = 'shadowcheck:' + d.day + ':' + mode
  const checks = p.drafts[key] || ''
  const items =
    mode === 0
      ? ['促音、拨音和长音没有漏拍', '意群之间自然停顿', '句末语气与范读一致']
      : mode === 1
        ? ['保留了「' + d.grammar.name + '」', '替换了一处人物、时间或动作', '活用与新主语相符']
        : d.criteria.speech.map((c) => feedbackLabel(c.title))
  return (
    <div className="soft self-record">
      <b>自查（{checks.length}/3）</b>
      {items.map((label, i) => (
        <label key={label}>
          <input
            type="checkbox"
            checked={checks.includes(String(i))}
            onChange={(e) => draft(key, e.target.checked ? checks + i : checks.replace(String(i), ''))}
          />
          {label}
        </label>
      ))}
    </div>
  )
}
export function excerptEntry(text: string, d: Course, zh: string) {
  let code = 0
  for (const c of text) code = (Math.imul(31, code) + c.charCodeAt(0)) | 0
  return {
    id: 'excerpt:' + d.day + ':' + code,
    kind: '摘抄' as const,
    day: d.day,
    front: text,
    back: zh || d.title,
    audio: text,
  }
}
const readingSizes = [18, 20, 23, 26]
const readingSpacing = [
  { label: '紧凑', ruby: 2.05, plain: 1.65 },
  { label: '标准', ruby: 2.35, plain: 1.95 },
  { label: '宽松', ruby: 2.7, plain: 2.25 },
]

function LocalNote({ d }: { d: Course }) {
  return (
    <aside className="culture-foot">
      <div>
        <h3>
          <MapPin size={16} />
          <TeachingText text={lessonHeadings[d.culture[0]] ?? d.culture[0]} day={d.day} />
        </h3>
        <p>
          <TeachingText text={d.culture[1]} day={d.day} />
        </p>
      </div>
    </aside>
  )
}

function Reading({ d, next }: PartProps) {
  const { p, save, draft } = useApp()
  const size = readingSizes.find((v) => String(v) === p.drafts['reader:size']) ?? 20
  const spacing = readingSpacing.find((v) => v.label === p.drafts['reader:spacing']) ?? readingSpacing[1]
  const [show, setShow] = useState(false)
  const begun = !!readRecord(p, clueKey(d.day))
  const found = submitted(p, d)
  const learned = p.steps[d.day]?.includes('精读')
  const [clipping, find] = useState(begun && !found)
  const excerpt = excerptEntry(d.japanese, d, d.zh)
  const back = () => {
    find(false)
    requestAnimationFrame(() =>
      document.querySelector('.reader-sheet')?.scrollIntoView({ block: 'start', behavior: 'instant' }),
    )
  }
  if (clipping) return <CloseReading d={d} next={next} back={back} size={size} spacing={spacing.plain} />
  return (
    <div className="stack">
      <article className="paper pad stack reader-sheet">
        <div className="reader-title">
          <h2>阅读</h2>
          <details className="reading-guide">
            <summary>
              <Settings2 />
              阅读设置 <ChevronDown />
            </summary>
            <div className="reading-preference" role="group" aria-label="日文字号">
              <span>字号</span>
              {readingSizes.map((v) => (
                <button key={v} aria-pressed={size === v} onClick={() => draft('reader:size', String(v))}>
                  {v}
                </button>
              ))}
            </div>
            <div className="reading-preference" role="group" aria-label="日文行距">
              <span>行距</span>
              {readingSpacing.map((v) => (
                <button
                  key={v.label}
                  aria-pressed={spacing === v}
                  onClick={() => draft('reader:spacing', v.label)}
                >
                  {v.label}
                </button>
              ))}
            </div>
            <p>点词查义，划选摘抄。其他课文也会沿用这里的字号和行距。</p>
            <p>
              <TeachingText text={d.goal} day={d.day} />
            </p>
          </details>
        </div>
        <div className="reading-actions">
          <RubyToggle />
          <SavedToggle />
          <AudioButton label="听全文" text={d.japanese} speed={p.speed} />
          <button className="link" onClick={() => find(true)}>
            <Paperclip size={16} />
            {found ? '看原句' : begun ? '继续选句' : '选原句'}
          </button>
        </div>

        <div
          className="passage reading"
          style={{ fontSize: size, lineHeight: p.furigana ? spacing.ruby : spacing.plain }}
        >
          <Japanese text={d.japanese} day={d.day} paragraphs={d.paragraphs} />
        </div>
        <div className="row split wrap">
          <button className="link" onClick={() => setShow(!show)}>
            <Languages />
            {show ? '收起译文' : '对照译文'}
          </button>
          <button
            className="link"
            onClick={() => document.querySelector('.breakdown')?.scrollIntoView({ block: 'start' })}
          >
            看长句解析 <ChevronDown />
          </button>
          <button className="link" disabled={!!p.items[excerpt.id]} onClick={() => save(excerpt)}>
            <Bookmark />
            {p.items[excerpt.id] ? '已摘抄' : '摘抄全文'}
          </button>
        </div>
        {show && <p className="soft">{d.zh}</p>}
        <LocalNote d={d} />
      </article>
      <Breakdown d={d} />
      <article className="paper pad stack clue-entry">
        <h2>原文依据</h2>
        <p lang={d.day > 35 ? 'ja' : 'zh-CN'}>{d.clue.prompt}</p>
        <button
          className={cx('btn', found || learned ? 'secondary' : 'primary')}
          onClick={() => find(true)}
        >
          <Paperclip />
          {found ? '查看所选原句' : begun ? '接着选原句' : '去文中选句'}
        </button>
        {(found || learned) && (
          <button className="btn primary back" onClick={next}>
            进入写作 <ArrowRight />
          </button>
        )}
      </article>
    </div>
  )
}
function Writing({ d, next, task: request }: PartProps) {
  const { p } = useApp()
  const [task, setTask] = usePosition(d, 'writing', 4)
  const [wi, setWi] = usePosition(d, 'word', d.words.length)
  useEffect(() => {
    if (request === 'sentence' || request === 'essay') {
      setTask(request === 'essay' ? 3 : 1)
      history.replaceState(null, '', '#' + dayPath(d.day, 4))
    }
  }, [request])
  const tasks = ['默写', '造句', '翻译', '作文'] as const
  return (
    <section className="paper pad stack">
      <div className="row split wrap">
        <h2>写作练习</h2>
        <span className="muted small">自选一项练习</span>
      </div>
      <div className="segments writing-tabs">
        {tasks.map((t, i) => (
          <button key={t} aria-pressed={i === task} onClick={() => setTask(i)}>
            {t}
            {p.steps[d.day]?.includes(t) && <small className="practice-mark">已练</small>}
          </button>
        ))}
      </div>
      {task === 0 ? (
        <>
          <div className="row split">
            <button className="link" onClick={() => setWi((wi + d.words.length - 1) % d.words.length)}>
              <ChevronLeft />
              上一个
            </button>
            <span>
              {wi + 1} / {d.words.length}
            </span>
            <button className="link" onClick={() => setWi((wi + 1) % d.words.length)}>
              下一个
              <ChevronRight />
            </button>
          </div>
          <Dictation key={wi} d={d} word={d.words[wi]} onPass={() => setTask(1)} />
        </>
      ) : (
        <OutputTask key={task} d={d} type={tasks[task] as '造句' | '翻译' | '作文'} next={next} />
      )}
    </section>
  )
}
function Consolidation({ d, next }: PartProps) {
  const day = d.day
  const area = region(day)
  const { p, commit, open, go } = useApp()
  const flow = stationProgress(p, day)
  const answers = d.quiz.map((_, i) => selection(p, quizItem(d.day, i)))
  const first = answers.findIndex((n) => n !== 0)
  const [index, setIndex] = usePosition(d, 'quiz', d.quiz.length, first < 0 ? 0 : first)
  const started = useRef(Date.now())
  const q = d.quiz[index],
    answer = answers[index]
  function choose(ans: number) {
    commit((s) => {
      const attempt = selectAnswer(s, quizItem(d.day, index), ans)
      if (!attempt) return
      const now = Date.now()
      s.drafts['position:' + d.day + ':quiz'] = String(index)
      logEvent(
        s,
        'daily:' + q.id,
        q.bank,
        ans === 0,
        8,
        d.day,
        '练习',
        (now - started.current) / 1000,
        now,
        attempt,
      )
      if (ans === 0) {
        reconcileQuestion(s, d, index, true)
      } else mistake(s, questionError(q, ans, q.id, d.day))
    })
  }
  const nextMiss = answers.findIndex((n) => n !== 0)
  const done = dayDone(p, d.day)
  return (
    <div className="stack">
      <section className="paper pad stack">
        <div className="row split">
          <h2>加练小测</h2>
          <span>答对 {answers.filter((n) => n === 0).length}/3 题</span>
        </div>
        <div className="segments">
          {d.quiz.map((t, i) => (
            <button
              key={i}
              aria-pressed={index === i}
              onClick={() => {
                setIndex(i)
                started.current = Date.now()
              }}
            >
              {t.bank}
              {answers[i] === 0 ? ' ✓' : ''}
            </button>
          ))}
        </div>
        <QuestionCard
          key={q.id}
          q={q}
          orderSeed={d.day * 17 + index}
          repaired={wasCorrected(p, quizItem(d.day, index))}
          answer={answer}
          pick={choose}
          reveal={answer >= 0}
        />
        {answer >= 0 && nextMiss >= 0 && (
          <button
            className="btn primary back"
            onClick={() => {
              if (answer !== 0)
                commit((s) => {
                  retryAnswer(s, quizItem(d.day, index))
                })
              else setIndex(nextMiss)
              started.current = Date.now()
            }}
          >
            {answer === 0 ? '下一项' : '再答一次'} <ArrowRight />
          </button>
        )}
      </section>
      {nextMiss < 0 && (
        <div className="paper pad stack lesson-finish">
          <div className="row wrap">
            <span className="seal">{done ? '済' : '合'}</span>
            <div>
              <h2>{done ? '已收下加练御朱印' : '三题都答对了'}</h2>
              <p>
                {done
                  ? '词句和五项加练已完成。本站词语、语法和汉字已加入复习。'
                  : '加练小测已完成。其余练习可以稍后再做。'}
              </p>
            </div>
          </div>
          <button className="btn primary" onClick={() => go(flow.nextPath)}>
            {flow.cleared ? '回到本站' : flow.nextLabel}
            <ArrowRight />
          </button>
          <p className="soft">{plan(p).advice}</p>
          <div className="row wrap">
            <button className="btn secondary" onClick={next}>
              {done
                ? day === area.end
                  ? '参加模拟考'
                  : day % 7 === 0
                    ? '参加周测'
                    : '下一站'
                : '继续加练'}
              <ArrowRight />
            </button>
            <button className="btn secondary" onClick={() => open('伴学', '复盘', '', d.day)}>
              <MessageCircleQuestion />
              AI 复盘
            </button>
            <button className="link" onClick={() => go('today')}>
              今日复习
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
const modes = [Core, Listening, Speaking, Reading, Writing, Consolidation]
const icons = [BookOpen, Headphones, Mic, ScrollText, PenLine, ListChecks]
const labels = ['词句', '听写', '跟读', '阅读', '写作', '小测']

function PracticeMenu({ d, idx }: { d: Course; idx: number }) {
  const { p, go, open } = useApp()
  const parts = p.steps[d.day] ?? []
  return (
    <div className="lesson-menu">
      <nav className="lesson-path" aria-label="本站练习">
        {stepNames.map((name, i) => {
          if (!idx && !i) return null
          const Icon = icons[i],
            ok = parts.includes(name)
          return (
            <button
              key={name}
              data-section={i}
              aria-current={i === idx ? 'step' : undefined}
              className={cx(i === idx && 'selected', ok && 'ok')}
              onClick={() => go(dayPath(d.day, i))}
            >
              <Icon />
              <span>{labels[i]}</span>
              {ok && (
                <small>
                  <Check aria-hidden />
                  <span className="visually-hidden">已练</span>
                </small>
              )}
            </button>
          )
        })}
      </nav>
      <div className="lesson-help">
        <button className="link" onClick={() => open('笔记', '', stationTitle(d.day), d.day)}>
          <NotebookPen />
          记笔记
        </button>
        <button className="link" onClick={() => open('伴学', '诊断', '', d.day)}>
          <MessageCircleQuestion />
          请伴学讲解
        </button>
        <button className="link" onClick={() => open('词典', '', '', d.day)}>
          <BookOpen />
          日中词典
        </button>
      </div>
    </div>
  )
}

export function LessonPage({ day, step, task }: { day: number; step: number; task?: string }) {
  const { p, commit, go } = useApp()
  const d = useLesson(day)
  const area = region(day)
  const parts = p.steps[day] || []
  const done = dayDone(p, day)
  const idx = step in modes ? step : 0
  const Unit = modes[idx]
  const { speech } = useServices()
  const readings = useMemo(() => {
    if (!speech) return null
    return new Set(
      [
        d.grammar.example,
        d.speak[1],
        d.japanese,
        d.translation[1],
        d.essay[2],
        ...d.listen.map((line) => line.jp),
        ...d.words.flatMap((w) => [wordId(w), w.example]),
      ].filter(Boolean),
    )
  }, [d, speech])
  const flow = stationProgress(p, day)
  const first = stepNames.findIndex((n) => !parts.includes(n))
  const practiced = stepNames.slice(1).filter((name) => parts.includes(name)).length
  useEffect(() => {
    if (p.day !== day || p.drafts[currentStop])
      commit((s) => {
        delete s.drafts[currentStop]
        s.day = d.day
      })
    return () => stop()
  }, [d.day])
  function next() {
    if (idx < 5) go(dayPath(day, idx + 1))
    else if (!done) go(dayPath(day, Math.max(0, first)))
    else if (day === area.end) go('exam/' + area.level)
    else if (day % 7 === 0) go('exam/boss' + day)
    else go('journal/' + (day + 1))
  }
  return (
    <div className="lesson stack" data-day={day}>
      <nav className="lesson-directions" aria-label="课程导航">
        <button className="link" onClick={() => go('journal/' + day)}>
          <ArrowLeft />
          回到手帐
        </button>
        <div className="lesson-turn">
          <button
            className="icon"
            disabled={day <= 1}
            onClick={() => go(dayPath(day - 1))}
            aria-label="切换到上一站"
          >
            <ChevronLeft />
          </button>
          <label className="lesson-picker">
            <span aria-hidden>{stationLabel(day)}</span>
            <ChevronDown aria-hidden />
            <select aria-label="跳转课程" value={day} onChange={(e) => go(dayPath(+e.target.value))}>
              {lessons.map((l) => (
                <option value={l.day} key={l.day}>
                  {stationLabel(l.day)}　{stationTitle(l.day)}
                </option>
              ))}
            </select>
          </label>
          <button
            className="icon"
            disabled={day >= 100}
            onClick={() => go(dayPath(day + 1))}
            aria-label="切换到下一站"
          >
            <ChevronRight />
          </button>
        </div>
        <button className="link" onClick={() => go('map/' + day)}>
          看路线
        </button>
      </nav>
      <header className="lesson-heading">
        <div className="row split wrap">
          <button className="lesson-letter" onClick={() => go(letterPath(day))}>
            <Mail size={16} />
            <span>{chapterLabel(day)}</span>
            <ChevronRight size={16} />
          </button>
          <span className="lesson-level">
            {area.level}
            {flow.cleared && <span className="badge teal">{flow.mastered ? '已掌握' : '已通关'}</span>}
          </span>
        </div>
        <h1>{stationTitle(day)}</h1>
        <StationSteps day={day} />
      </header>
      <main className="stack unit" key={day + '-' + idx}>
        {idx > 0 && (
          <details className="lesson-practice learn-fold">
            <summary>
              <span>
                加练（{labels[idx]}）<small>已练 {practiced}/5 项</small>
              </span>
              <ChevronDown />
            </summary>
            <PracticeMenu d={d} idx={idx} />
          </details>
        )}
        <LessonReadings.Provider value={idx < 5 ? readings : null}>
          <Unit d={d} next={next} task={task} />
        </LessonReadings.Provider>
        {idx !== 0 && idx !== 3 && <LocalNote d={d} />}
        {done && idx !== 0 && idx !== 5 && (
          <button className="btn secondary" onClick={() => go('map/' + day)}>
            <Flag />
            查看加练御朱印
          </button>
        )}
      </main>
    </div>
  )
}

export function Practice() {
  const { p, go, open } = useApp()
  const [day, setDay] = useState(p.day)
  const d = useLesson(day)
  const insight = plan(p)
  const [scope, setScope] = useState(region(day).level)
  const [line, setLine] = useState(0)
  const audio = useAudio()
  const now = Math.max(0, audio ? d.listen.findIndex((t) => t.jp === audio) : line)
  const training = [
    { name: '听写', text: '逐句听写，可慢放', icon: Headphones },
    { name: '跟读', text: '录音与范读对照', icon: Mic },
    { name: '阅读', text: '长句解析与选句', icon: BookOpen },
    { name: '写作练习', text: '造句、翻译和作文', icon: PenLine },
  ]
  useEffect(() => () => stop(), [])
  function change(n: number) {
    stop()
    setLine(0)
    setDay(n)
    setScope(region(n).level)
  }
  return (
    <div className="practice stack">
      <div className="page-title">
        <div>
          <h1>听说读写</h1>
        </div>
        <button className="btn secondary" onClick={() => go('exam')}>
          <ListChecks />
          模拟考
        </button>
      </div>
      <div className="paper pad stack">
        <div className="row split wrap">
          <h2>选择站点</h2>
          <div className="row wrap">
            <select
              aria-label="选择级别"
              value={scope}
              onChange={(e) => change(lessons.find((l) => region(l.day).level === e.target.value)!.day)}
            >
              {['N5', 'N4', 'N3', 'N2', 'N1'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <select aria-label="练习站点" value={d.day} onChange={(e) => change(+e.target.value)}>
              {lessons
                .filter((l) => region(l.day).level === scope)
                .map((l) => (
                  <option key={l.day} value={l.day}>
                    {stationLabel(l.day)} {stationTitle(l.day)}
                  </option>
                ))}
            </select>
          </div>
        </div>
        <div className="practice-grid">
          {training.map(({ name, text, icon: Icon }, i) => (
            <button key={name} onClick={() => go(dayPath(day, i + 1))}>
              <Icon />
              <b>{name}</b>
              <p>{text}</p>
              <ChevronRight aria-hidden />
            </button>
          ))}
        </div>
        <p>
          <TeachingText text={d.goal} day={d.day} />
        </p>
        <div className="row wrap">
          <button className="link" onClick={() => go(dayPath(day))}>
            看本站词句 <ArrowRight />
          </button>
          <button className="link" onClick={() => open('伴学', '对话', d.speak[0], day)}>
            <MessageCircle />
            和旅伴对话
          </button>
        </div>
      </div>
      <div className="paper pad stack">
        <div className="row split wrap">
          <h2 className="row">
            <Globe2 />
            对话连播
          </h2>
          <Speed />
        </div>
        <div className="row split">
          <strong>
            {stationLabel(day)}　{stationTitle(day)}
          </strong>
          <span>
            第 {now + 1}/{d.listen.length} 句
          </span>
        </div>
        <p>{d.listen[now].zh}</p>
        <div className="row wrap">
          <AudioSequence
            key={day + ':' + line}
            lines={d.listen.slice(line).map((l) => l.jp)}
            after={() => {
              setLine(0)
              setDay(day === 100 ? 1 : day + 1)
              setScope(region(day === 100 ? 1 : day + 1).level)
            }}
            label="播放本段"
            rate={p.speed}
          />
          <button
            className="link"
            onClick={() => {
              stop()
              setLine((now + 1) % d.listen.length)
            }}
          >
            下一句 <ChevronRight />
          </button>
          <button className="link" onClick={() => change(day === 100 ? 1 : day + 1)}>
            下一站 <ChevronRight />
          </button>
          {audio && (
            <span className="small muted" lang="ja">
              {audio}
            </span>
          )}
        </div>
      </div>
      <div className="paper pad stack">
        <h2>复习建议</h2>
        <p>{insight.advice}</p>
        <div className="row wrap">
          <button
            className="btn primary"
            onClick={() => (insight.weak.open ? open('错题') : go('today'))}
          >
            开始复习 <ArrowRight />
          </button>
          <button className="link" onClick={() => open('伴学', '顾问', '', d.day)}>
            <MessageCircleQuestion />
            调整学习计划
          </button>
        </div>
      </div>
    </div>
  )
}
