import { readRecord } from '../lib/domains'
import { quizItem, wasCorrected, selection, selectAnswer, retryAnswer } from '../records/answers'
import { Breakdown } from './Breakdown'
import { useEffect, useRef, useState } from 'react'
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
import { dayLabel, region, type Course, wordId } from '../lib/course'
import { postState } from '../story/post'
import { adventurePath, stopFor, currentStop } from '../adventure/route'
import { resume, sessionKey } from '../adventure/session'
import { chapterFor, letterPath } from '../story/chapters'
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
import { AudioButton } from '../ui/AudioButton'
import { Dictation, OutputTask, mark } from '../ui/Output'
import { Recorder, Speed } from '../ui/VoiceLab'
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
export function GrammarBlock({ d }: { d: Course }) {
  const { save, p, go } = useApp()
  const g = d.grammar,
    cue = grammarCue(d)
  const seen = !!p.items[cue.id]
  return (
    <div className="grammar-block stack">
      <div className="row split wrap">
        <div>
          <span className="eyebrow">{g.tag}</span>
          <h2 lang="ja">
            <TeachingText text={g.name} day={d.day} />
          </h2>
        </div>
        <button className="link" disabled={seen} onClick={() => save({ ...cue, kind: '语法' }, cue)}>
          <Bookmark />
          {seen ? '已收藏' : '收藏语法'}
        </button>
      </div>
      <p>
        <TeachingText text={g.meaning} day={d.day} />
      </p>
      <div className="connection">
        <b>接续</b>
        <p>
          <TeachingText text={g.connect} day={d.day} />
        </p>
      </div>
      <div className="soft">
        <div className="row split">
          <Japanese text={g.example} day={d.day} />
          <AudioButton icon text={g.example} label="听例句" />
        </div>
        <p className="muted">{g.zh}</p>
      </div>
      <p>
        <span className="badge">易混辨析</span>　<TeachingText text={g.contrast} day={d.day} />
      </p>
      <GrammarContrast key={d.day} d={d} />
      {d.day >= 61 && (
        <button className="link" onClick={() => go('press/' + d.day)}>
          沿途小报 · 再校对三句话 <ArrowRight />
        </button>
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
        辨析挑战 {active ? <ChevronUp /> : <ChevronDown />}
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
                {choice === 0 ? '判断正确' : '再看区别'} · 对应的是 {order.indexOf(0) === 0 ? 'A' : 'B'}
              </strong>
              <p>
                <TeachingText text={why} day={d.day} />
              </p>
              <div className="row wrap">
                <button className="link" onClick={() => answer(-1)}>
                  再辨一次
                </button>
                <button className="link" onClick={() => go(dayPath(d.day, 4) + '/sentence')}>
                  自己造句 <ArrowRight />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
function Core({ d, next }: PartProps) {
  const { p, commit } = useApp()
  const [expanded, setExpanded] = useState(false)
  const [all, setAll] = useState(false)
  const [entered, setEntered] = useState(false)
  function complete() {
    const ok = commit((s) => {
      addCourse(s, d)
      finishStep(s, d, '新知')
      logEvent(s, 'core:' + d.day, '语法', true, 8, d.day)
    })
    if (ok) {
      notify('本课词汇、汉字和语法已加入智能复习')
      next()
    }
  }
  return (
    <div className="stack lesson-notes">
      <article className="lesson-question">
        <h2>先想一想</h2>
        <p>
          <TeachingText text={d.warm} day={d.day} />
        </p>
        <button className="link back" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? '收起参考' : '看参考思路'} {expanded ? <ChevronUp /> : <ChevronDown />}
        </button>
        {expanded && (
          <div className="soft">
            <TeachingText text={d.recall} day={d.day} />
          </div>
        )}
      </article>
      <section className="paper pad">
        <GrammarBlock d={d} />
      </section>
      <section className="paper pad stack">
        <div className="row split wrap">
          <h2>
            本课单词 <small className="muted">{d.words.length} 个</small>
          </h2>
          <RubyToggle />
        </div>
        <div className="kanji">
          <b lang="ja">
            <TeachingText text={d.kanji[0]} day={d.day} />
          </b>
          <p>
            <TeachingText text={d.kanji[1]} day={d.day} />
          </p>
        </div>
        <div className="word-list">
          {d.words.slice(0, all ? d.words.length : 3).map((w) => (
            <WordCard key={wordId(w)} w={w} />
          ))}
        </div>
        <button className="link" onClick={() => setAll(!all)}>
          {all ? '收起词表' : '展开其余 ' + (d.words.length - 3) + ' 个词'}
          {all ? <ChevronUp /> : <ChevronDown />}
        </button>
      </section>
      {entered ? (
        <article className="paper pad stack">
          <Dictation d={d} word={d.words[d.day % d.words.length]} onPass={complete} />
        </article>
      ) : (
        <div className="row split wrap">
          <button className="btn secondary" onClick={() => setEntered(true)}>
            先默写一个词 <PenLine />
          </button>
          <button className="btn primary" onClick={complete}>
            {p.steps[d.day]?.includes('新知') ? '继续精听' : '学完新知，加入复习'} <ArrowRight />
          </button>
        </div>
      )}
      {entered && (
        <button className="link" onClick={complete}>
          稍后再练，继续精听 <ArrowRight />
        </button>
      )}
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
          <h2>精听会话</h2>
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
              onClick={() => (audio === line.jp ? stop() : void play(line.jp, { speed: p.speed, loop }))}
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
              if (audio === line.jp) void play(line.jp, { speed: p.speed, loop: !loop })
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
            {show ? '返回盲听' : '盲听 · 显示原文'}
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
                  void play(jp, { speed: p.speed, loop })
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
                      void play(jp, { speed: p.speed, loop })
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
        <h2>第 {index + 1} 句 · 听写</h2>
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
        <p className="small muted">写对一句或填对一处就能过关。想多练一遍，可以收起原文再听。</p>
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
          <h2>开口练习</h2>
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
            先听一遍整句，再落后半拍跟读。
            <TeachingText text={d.speak[0]} day={d.day} />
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
              <TeachingText text={d.speak[0]} day={d.day} />
            </p>
            <button className="link" onClick={() => open('伴学', '对话', d.speak[0], d.day)}>
              <MessageCircle />
              进入情境对话
            </button>
          </div>
        )}
        <button className="link back" onClick={() => setModel(!model)}>
          {model ? '收起范读文字' : '查看范读文字'}
          <ChevronDown />
        </button>
        {model && <Japanese text={sample} />}
        <Recorder
          key={mode}
          standard={sample}
          onListen={() => commit((s) => mark(s, d.day, '录音自查'))}
        />
        <ShadowChecklist d={d} mode={mode} />
        {listened && (
          <div className="soft stack">
            <p>再听听自己的句尾，有没有拖长？促音和长音各占一拍，也要留够时间。</p>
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
              已对照自查，继续 <ArrowRight />
            </button>
          </div>
        )}
      </article>
      <article className="paper pad stack">
        <h2>脱稿复述</h2>
        <p className="muted">可以先大声说，再写下刚才的表达。录音回放自查或文字复述完成一项即可。</p>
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
        : d.criteria.speech.map((c) => c.title)
  return (
    <div className="soft self-record">
      <b>自查清单 · {checks.length} / 3</b>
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
          沿途见闻 · <TeachingText text={d.culture[0]} day={d.day} />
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
          <h2>分级精读</h2>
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
            <p>点词查义，划选一段可摘抄。字号和行距会沿用到其他课文。</p>
            <p>
              本课目标 · <TeachingText text={d.goal} day={d.day} />
            </p>
          </details>
        </div>
        <div className="reading-actions">
          <RubyToggle />
          <SavedToggle />
          <AudioButton label="听全文" text={d.japanese} speed={p.speed} />
          <button className="link" onClick={() => find(true)}>
            <Paperclip size={16} />
            {found ? '看夹句' : begun ? '接着夹句' : '夹一句原文'}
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
            看长句拆解 <ChevronDown />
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
        <h2>读懂了吗？</h2>
        <p lang={d.day > 35 ? 'ja' : 'zh-CN'}>{d.clue.prompt}</p>
        <button
          className={cx('btn', found || learned ? 'secondary' : 'primary')}
          onClick={() => find(true)}
        >
          <Paperclip />
          {found ? '重看夹好的原句' : begun ? '回到上次的夹句' : '去原文夹一句'}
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
        <h2>写作工坊</h2>
        <span className="muted small">完成造句、翻译或作文任一项</span>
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
function Checkpoint({ d, next }: PartProps) {
  const day = d.day
  const area = region(day)
  const { p, commit, open, go } = useApp()
  const chapter = chapterFor(day)
  const stop = stopFor(day)
  const mission = stop && !resume(stop, readRecord(p, sessionKey(stop)), 0).firstRun ? stop : null
  const endOfChapter = chapter.end === day && !postState(p, chapter).sent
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
          <h2>过关小测</h2>
          <span>{answers.filter((n) => n === 0).length} / 3 已过</span>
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
              <h2>{done ? '已获得本课御朱印' : '三题全部答对'}</h2>
              <p>
                {done ? '这课的词、语法和汉字都在复习卡里了。' : '还有练习没做完。打勾的部分可以跳过。'}
              </p>
            </div>
          </div>
          {done && (mission || endOfChapter) && (
            <button
              className="btn primary"
              onClick={() => go(mission ? adventurePath(mission) : letterPath(day))}
            >
              {mission ? <Flag /> : <Mail />}
              {mission
                ? '沿途委托 · ' + mission.task
                : day === 100
                  ? '去教室门口迎新'
                  : '给' + chapter.place + '回信'}
              <ArrowRight />
            </button>
          )}
          <p className="soft">{plan(p).advice}</p>
          <div className="row wrap">
            <button
              className={cx('btn', done && (mission || endOfChapter) ? 'secondary' : 'primary')}
              onClick={next}
            >
              {done
                ? day === area.end
                  ? '进入 ' + area.level + ' 模考'
                  : day % 7 === 0
                    ? '参加周测'
                    : '下一站'
                : '接着练'}
              <ArrowRight />
            </button>
            <button className="btn secondary" onClick={() => open('伴学', '复盘', '', d.day)}>
              <MessageCircleQuestion />
              AI 复盘
            </button>
            <button className="link" onClick={() => go('review')}>
              智能复习
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
const modes = [Core, Listening, Speaking, Reading, Writing, Checkpoint]
const icons = [BookOpen, Headphones, Mic, ScrollText, PenLine, ListChecks]
const labels = ['核心新知', '听力听写', '口语跟读', '分级精读', '主动写作', '过关小测']
const phases = ['学', '练', '练', '练', '练', '测'] as const
export function LessonPage({ day, step, task }: { day: number; step: number; task?: string }) {
  const { p, commit, go, open } = useApp()
  const d = useLesson(day)
  const chapter = chapterFor(day)
  const area = region(d.day)
  const parts = p.steps[d.day] || []
  const done = dayDone(p, d.day)
  const idx = step in modes ? step : 0
  const Unit = modes[idx]
  const first = stepNames.findIndex((n) => !parts.includes(n))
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
    <div className="lesson stack">
      <nav className="lesson-directions" aria-label="课程导航">
        <button className="link" onClick={() => go('map/' + d.day)}>
          <ArrowLeft />
          返回巡礼地图
        </button>
        <button className="link" onClick={() => go('journal/' + d.day)}>
          <BookOpen />
          本课手帐
        </button>
        <div className="row wrap tight lesson-turn">
          <button
            className="icon"
            disabled={day <= 1}
            onClick={() => go(dayPath(day - 1))}
            aria-label="上一课"
          >
            <ChevronLeft />
          </button>
          <select aria-label="跳转课程" value={day} onChange={(e) => go(dayPath(+e.target.value))}>
            {lessons.map((l) => (
              <option value={l.day} key={l.day}>
                {dayLabel(l.day)} · {l.title}
              </option>
            ))}
          </select>
          <button
            className="icon"
            disabled={day >= 100}
            onClick={() => go(dayPath(day + 1))}
            aria-label="下一课"
          >
            <ChevronRight />
          </button>
        </div>
      </nav>
      <header className="lesson-heading">
        <div className="row lesson-no">
          <span className="station-no">
            <span className="visually-hidden">第 </span>
            {String(day).padStart(2, '0')}
            <span className="visually-hidden"> 课</span>
          </span>
          <span>{area.level}</span>
          {done && <span className="badge teal">已通关</span>}
        </div>
        <button className="lesson-letter" onClick={() => go(letterPath(day))}>
          <Mail size={17} />
          <span>
            {chapter.place}来信 · {chapter.title}
          </span>
          <ChevronRight size={16} />
        </button>
        <h1>{d.title}</h1>
        {idx !== 3 && (
          <p>
            <TeachingText text={d.goal} day={d.day} />
          </p>
        )}
      </header>
      <div className="lesson-body">
        <aside className="lesson-menu stack">
          <nav className="lesson-path" aria-label="本课练习">
            {stepNames.map((name, i) => {
              const Icon = icons[i],
                ok = parts.includes(name)
              return (
                <button
                  key={i}
                  aria-current={i === idx ? 'step' : undefined}
                  className={cx(i === idx && 'selected', ok && i !== 4 && i !== 2 && 'ok')}
                  onClick={() => go(dayPath(day, i))}
                >
                  <em className="step-phase" data-phase={phases[i]}>
                    {phases[i]}
                  </em>
                  <Icon />
                  <span>{labels[i]}</span>
                  <small>
                    {ok ? i === 4 || i === 2 ? '已练' : <Check /> : String(i + 1).padStart(2, '0')}
                  </small>
                </button>
              )
            })}
          </nav>
          <section className="lesson-help">
            <button className="link" onClick={() => open('笔记', '', d.title, day)}>
              <NotebookPen />
              随手笔记
            </button>
            <button className="link" onClick={() => open('伴学', '诊断', '', day)}>
              <MessageCircleQuestion />
              伴学讲解
            </button>
            <button className="link" onClick={() => open('词典', '', '', day)}>
              <BookOpen />
              日中词典
            </button>
          </section>
        </aside>
        <main className="stack unit" key={day + '-' + idx}>
          <Unit d={d} next={next} task={task} />
          {idx !== 3 && <LocalNote d={d} />}
          {done && idx !== 5 && (
            <button className="btn secondary" onClick={() => go('map/' + day)}>
              <Flag />
              回到地图查看御朱印
            </button>
          )}
        </main>
      </div>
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
    { name: '盲听与听写', text: '听不清的句子可以慢放', icon: Headphones },
    { name: '影子跟读', text: '录下自己的声音，对照着听', icon: Mic },
    { name: '精读与拆句', text: '找出主句，点词查意思', icon: BookOpen },
    { name: '写作工坊', text: '练默写、翻译和作文', icon: PenLine },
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
          <h1>训练道场</h1>
        </div>
        <button className="btn secondary" onClick={() => go('exam')}>
          <ListChecks />
          模拟考与周测
        </button>
      </div>
      <div className="paper pad stack">
        <div className="row split wrap">
          <h2>今天练哪一课？</h2>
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
            <select aria-label="训练课程" value={d.day} onChange={(e) => change(+e.target.value)}>
              {lessons
                .filter((l) => region(l.day).level === scope)
                .map((l) => (
                  <option key={l.day} value={l.day}>
                    {dayLabel(l.day)} {l.title}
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
            学习整课 <ArrowRight />
          </button>
          <button className="link" onClick={() => open('伴学', '对话', d.speak[0], day)}>
            <MessageCircle />
            与旅伴对话
          </button>
        </div>
      </div>
      <div className="paper pad stack">
        <div className="row split wrap">
          <h2 className="row">
            <Globe2 />
            旅途电台
          </h2>
          <Speed />
        </div>
        <div className="row split">
          <strong>
            {dayLabel(day)} · {d.title}
          </strong>
          <span>第 {now + 1} 句</span>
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
            下一课 <ChevronRight />
          </button>
          {audio && (
            <span className="small muted" lang="ja">
              {audio}
            </span>
          )}
        </div>
      </div>
      <div className="paper pad stack">
        <h2>再练一会儿</h2>
        <p>{insight.advice}</p>
        <div className="row wrap">
          <button
            className="btn primary"
            onClick={() => (insight.weak.open ? open('错题') : go('review'))}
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
