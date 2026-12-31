import { feedbackLabel, activityLabel } from '../lib/feedbackLabels'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  NotebookPen,
  ScanText,
  Check,
  ChevronDown,
  Feather,
  RotateCcw,
  MessageSquareText,
} from 'lucide-react'
import { toHiragana, toKatakana } from 'wanakana'
import { useApp } from '../lib/app'
import { type Course, type Word, wordId } from '../lib/course'
import { compareText, kanaOf, gapFor, mora } from '../lib/japanese'
import { type Output, correctOutput, minimum } from '../lib/correction'
import {
  enqueue,
  finishStep,
  grammarCue,
  fix,
  logEvent,
  mistake,
  wordCue,
  uniqueAdd,
  type Profile,
} from '../lib/profile'
import { Japanese, TeachingText } from './Japanese'
import { AudioButton } from './AudioButton'
import { notify } from '../lib/storage'
import { Coach } from '../services/Coach'
import './output.css'

export function JapaneseInput({
  id,
  placeholder = '用日语作答',
  max = 500,
  multi = false,
}: {
  id: string
  placeholder?: string
  max?: number
  multi?: boolean
}) {
  const { draft, p } = useApp()
  const value = p.drafts[id] || ''
  function convert(kata: boolean) {
    if (!value.trim()) return notify('先输入罗马音，如 watashi。')
    let v = value.replace(/[a-zA-Z'-]+/g, (s) => (kata ? toKatakana(s) : toHiragana(s.toLowerCase())))
    if (v === value) v = kata ? toKatakana(v) : toHiragana(v)
    draft(id, v.slice(0, max))
  }
  return (
    <div className="jp-input">
      <textarea
        rows={multi ? 6 : 2}
        spellCheck={false}
        className={multi ? 'long' : ''}
        lang="ja"
        value={value}
        placeholder={placeholder}
        maxLength={max}
        aria-label={placeholder}
        onChange={(e) => draft(id, e.currentTarget.value)}
      />
      <div className="row split wrap">
        <div className="row tight">
          <span className="small muted">罗马音转换</span>
          <button className="link" onClick={() => convert(false)}>
            平假名
          </button>
          <button className="link" onClick={() => convert(true)}>
            片假名
          </button>
        </div>
        <small className={value.length === max ? 'warning' : 'muted'}>
          {value.length} / {max}
        </small>
      </div>
    </div>
  )
}
function Clue({ result }: { result: ReturnType<typeof compareText> }) {
  return (
    <div className={'feedback ' + (result.exact ? 'ok' : 'warn')} role="status">
      <strong>
        {result.exact ? '拼写正确' : `匹配度 ${result.score}%（${result.distance} 处差异）`}
      </strong>
      {!result.exact && (
        <div>
          参考写法　<span lang="ja">{result.target}</span>
          {result.reading !== result.target && <p lang="ja">{result.reading}</p>}
        </div>
      )}
      {result.diffs.map((v, i) => (
        <p key={i}>
          第 {v.index} 处　<del>{v.given || '漏写'}</del> → <b>{v.want || '删去'}</b>　{v.note}
        </p>
      ))}
      {result.distance > 10 && <small>先改前 10 处，再提交。</small>}
    </div>
  )
}
export function mark(s: Profile, day: number, key: string) {
  uniqueAdd((s.steps[day] ??= []), key)
}
export function Dictation({
  d,
  word,
  line = 0,
  onPass,
  gap = false,
}: {
  d: Course
  word?: Word
  line?: number
  onPass?: () => void
  gap?: boolean
}) {
  const { p, commit, open } = useApp()
  const id = (word ? 'spell:' + wordId(word) : (gap ? 'gap:' : 'listen:') + line) + ':' + d.day
  const [marked, setMarked] = useState<string | null>(null)
  const started = useRef(Date.now())
  const value = p.drafts[id] || ''
  const sentence = d.listen[line].jp
  const fill = gapFor(sentence, d)
  const target = word?.term || (gap ? fill.answer : sentence)
  const reading = word?.reading || (gap ? fill.reading : kanaOf(target))
  const clue = word ? word.zh : gap ? fill.prompt : '第 ' + (line + 1) + ' 句听写'
  const result = marked === value ? compareText(value, target, reading) : null
  const skill = word ? '词汇' : '听力'
  function submit() {
    if (!value.trim()) return
    const r = compareText(value, target, reading)
    setMarked(value)
    commit((s) => {
      logEvent(s, id, skill, r.exact, 8, d.day, '练习', (Date.now() - started.current) / 1000)
      if (word) enqueue(s, wordCue(word, d.day))
      if (r.exact) {
        fix(s, id)
        if (!word) finishStep(s, d, '听力')
        else mark(s, d.day, '默写')
      } else {
        mistake(s, {
          id,
          day: d.day,
          skill,
          prompt: clue,
          given: value,
          answer: target,
          why: r.diffs[0]?.note + ' 读音为「' + reading + '」。',
          audio: word ? wordId(word) : sentence,
        })
      }
    })
  }
  return (
    <div className="stack">
      {word && (
        <div className="row split wrap">
          <div>
            <span className="eyebrow">按词义或读音默写</span>
            <h2>{clue}</h2>
          </div>
          <AudioButton text={wordId(word)} label="听单词" speed={p.speed} />
        </div>
      )}
      {gap && (
        <div className="soft">
          <p className="gap-sentence" lang="ja">
            {fill.prompt}
          </p>
          <span className="muted small">空白处共 {mora(reading).length} 拍，只填缺少的部分</span>
        </div>
      )}
      <JapaneseInput
        id={id}
        placeholder={word ? '默写单词，可用假名' : gap ? '填入缺少的部分' : '听写整句，可用假名'}
      />
      <div className="row wrap">
        {result?.exact ? (
          <button className="btn primary" onClick={onPass}>
            <Check />
            完成，继续 <ArrowRight />
          </button>
        ) : (
          <button className="btn primary" disabled={!value.trim() || !!result} onClick={submit}>
            {gap ? '检查填空' : word ? '提交默写' : '提交听写'}
          </button>
        )}
        <span className="small muted">标点和全半角不计，注意长短音和清浊</span>
      </div>
      {result && (
        <div data-gap-answer={gap ? target : undefined}>
          <Clue result={result} />
          <div className="row wrap beats" aria-label="按拍核对">
            {mora(normalizeBeats(reading)).map((m, i) => (
              <span key={i} lang="ja">
                {m}
              </span>
            ))}
          </div>
        </div>
      )}
      {result && !result.exact && (
        <button
          className="link back"
          onClick={() =>
            open('伴学', '诊断', clue + '\n我的答案 ' + value + '\n参考答案 ' + target, d.day)
          }
        >
          <MessageSquareText />
          分析错因
        </button>
      )}
    </div>
  )
}
function normalizeBeats(s: string) {
  return s.replace(/[。、？！?!「」『』\s]/g, '')
}
type Report = ReturnType<typeof correctOutput>

function WritingReport({ report, revise }: { report: Report; revise: (sentence?: string) => void }) {
  const { details, warnings, target, guidance, matching, transfer, evidence } = report
  const ready = report.form === 'ready'
  const marked = details.filter((n) => n.notes.length)
  const hints = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const panel = hints.current
    if (!panel) return
    const { bottom } = panel.getBoundingClientRect()
    if (bottom > window.innerHeight - 24) panel.scrollIntoView({ block: 'start' })
  }, [report])
  return (
    <div className="stack correction" role="status">
      <div ref={hints} className="feedback form-feedback" data-form={report.form}>
        <div className="row split wrap">
          <strong className="row">
            <ScanText size={18} />
            离线检查
          </strong>
          <span className="form-label">{ready ? '已找到结构线索' : '建议修改'}</span>
        </div>
        <p className="scope-copy">这里只检查形式。人物、意思和语气还要自己核对。</p>
        <div className="form-summary">
          <span>日文 {report.size} 字</span>
          <span>{details.length} 句</span>
          {marked.length > 0 && <span>{marked.length} 句待核对</span>}
        </div>
        {warnings.map((w) => (
          <p className="form-warning" key={w}>
            {w}
          </p>
        ))}
        {evidence.length > 0 && (
          <div className="criteria">
            <b>任务要点</b>
            {evidence.map(({ title, match }) => (
              <div key={title} className="row split wrap">
                <span>{feedbackLabel(title)}</span>
                <span>{match ? '见「' + match + '」' : '核对是否换了说法'}</span>
              </div>
            ))}
          </div>
        )}
        {matching && (
          <div className="translation-note">
            <b>{matching.exact ? '与示例一致' : '核对用词和动作方向'}</b>
            <p>
              {transfer.length
                ? '两句都用到「' + transfer.join('」「') + '」'
                : '译法可以不同。请核对谁做了什么、有没有做。'}
            </p>
          </div>
        )}
      </div>
      {details.map(({ sentence, notes, edited, highlight, proof }, i) => (
        <div key={i} className="sentence-note">
          <div className="row split">
            <span className="eyebrow">第 {i + 1} 句</span>
            {notes.length > 0 && (
              <button className="link" onClick={() => revise(sentence)}>
                修改这句
              </button>
            )}
          </div>
          <p lang="ja">
            {proof && sentence.slice(proof.start, proof.end) === proof.surface ? (
              <>
                {sentence.slice(0, proof.start)}
                <mark>{proof.surface}</mark>
                {sentence.slice(proof.end)}
              </>
            ) : (
              sentence
            )}
          </p>
          {notes.map((n) => (
            <p key={n} className="warning">
              {n}
            </p>
          ))}
          {edited !== sentence && (
            <p className="edit-sample">
              参考改法　<span lang="ja">{edited}</span>
            </p>
          )}
          <p className="small muted">{highlight}</p>
        </div>
      ))}
      <div className="soft reference-writing">
        <div className="row split">
          <b>参考表达</b>
          <AudioButton icon text={target} label="听参考表达" />
        </div>
        <Japanese text={target} />
        <p>{guidance}</p>
      </div>
    </div>
  )
}

export function OutputTask({ d, type, next }: { d: Course; type: Output; next: () => void }) {
  const { p, commit, open } = useApp()
  const [checked, setChecked] = useState<{
    text: string
    key: string
    report: Report
    recorded: boolean
  } | null>(null)
  const started = useRef(Date.now())
  const section = useRef<HTMLElement>(null)
  const id = 'output:' + d.day + ':' + type
  const required = type === '造句' ? d.words[Number(p.drafts['require:' + d.day] ?? -1)] : undefined
  const key = id + ':' + (required?.term ?? '')
  const val = p.drafts[id] || ''
  const report = checked?.key === key && checked.text === val ? checked.report : null
  const task =
    type === '复述'
      ? d.speak[0]
      : type === '造句'
        ? '用「' +
          d.grammar.name +
          '」写一句和“' +
          d.title +
          '”有关的话。试着替换例句中的人物、时间或对象。'
        : type === '翻译'
          ? d.translation[0]
          : d.essay[0]
  const complete = report?.form === 'ready' || report?.allowSelf
  const skill = type === '复述' ? '口语' : '写作'
  function submit() {
    if (!val.trim() || report) return
    const result = correctOutput(d, type, val, required)
    // Keep a specific repair task when a visible constraint is missing.
    // Do not classify possible paraphrases as wrong merely for low overlap.
    const recorded =
      result.form === 'revise' &&
      !result.allowSelf &&
      commit((s) => {
        logEvent(s, id, skill, false, 0, d.day, '练习', (Date.now() - started.current) / 1000)
        mistake(s, {
          id,
          day: d.day,
          skill,
          prompt: task,
          answer: result.target,
          given: val,
          why: [...result.warnings, ...result.details.flatMap((x) => x.notes), result.guidance]
            .join(' ')
            .slice(0, 1400),
          audio: result.target,
        })
      })
    setChecked({ key, text: val, report: result, recorded })
  }
  function revise(sentence?: string) {
    setChecked(null)
    locate(sentence)
  }
  function locate(sentence?: string) {
    const input = section.current?.querySelector('textarea')
    if (!input) return
    input.focus({ preventScroll: true })
    input.scrollIntoView({ block: 'center' })
    const start = sentence ? input.value.indexOf(sentence) : -1
    if (start >= 0 && sentence) input.setSelectionRange(start, start + sentence.length)
  }
  function finish() {
    if (!report || !complete) return
    const saved = commit((s) => {
      if (type === '复述') finishStep(s, d, '口语')
      else {
        mark(s, d.day, type)
        finishStep(s, d, '写作')
      }
      mark(s, d.day, type + '自评')
      if (type === '造句') enqueue(s, grammarCue(d))
      if (required) enqueue(s, wordCue(required, d.day))
      fix(s, id)
      logEvent(s, id, skill, true, 12, d.day, '练习', (Date.now() - started.current) / 1000)
    })
    if (saved) {
      setChecked(null)
      next()
    }
  }
  function tutor() {
    const prompt =
      task +
      (required ? ' 指定词「' + required.term + '」。' : '') +
      (type === '作文' ? ' ' + d.essay[1] : '')
    open('伴学', '精批', type + '任务：' + prompt + '\n学习者作答：' + val, d.day)
  }
  return (
    <section className="stack output-task" ref={section}>
      <div>
        <span className="eyebrow">
          {type === '翻译'
            ? '中译日'
            : type === '复述'
              ? '情境复述'
              : type === '作文'
                ? '主题短文'
                : '限定语法'}
          （建议 {minimum(d, type)} 字起）
        </span>
        <h3 className="prompt">{activityLabel(task)}</h3>
      </div>
      {type === '作文' && (
        <p className="muted">
          <TeachingText text={d.essay[1]} day={d.day} />
        </p>
      )}
      {type === '造句' && (
        <>
          <details className="details">
            <summary>
              接续提示 <ChevronDown />
            </summary>
            <p>
              <TeachingText text={d.grammar.connect} day={d.day} />
            </p>
            <p>
              <TeachingText text={d.grammar.meaning} day={d.day} />
            </p>
          </details>
          <label className="row wrap small">
            指定用词
            <select
              value={p.drafts['require:' + d.day] ?? '-1'}
              onChange={(e) => {
                setChecked(null)
                const selection = e.currentTarget.value
                commit((s) => {
                  s.drafts['require:' + d.day] = selection
                })
              }}
            >
              <option value="-1">不限用词</option>
              {d.words.map((w, i) => (
                <option key={w.term} value={i}>
                  {w.term}（{w.zh}）
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <JapaneseInput
        key={id}
        id={id}
        placeholder={'用日语完成' + type}
        multi={type === '作文'}
        max={type === '作文' ? 5000 : 900}
      />
      <div className="output-actions">
        <div>
          <button className="btn primary" disabled={!val.trim() || !!report} onClick={submit}>
            <Feather />
            提交{type}
          </button>
          <small>离线检查，草稿自动保存</small>
        </div>
        <Coach key={key} d={d} text={val} type={type} required={required} locate={locate}>
          <div>
            <button className="btn secondary" disabled={!val.trim()} onClick={tutor}>
              <MessageSquareText />请 AI 批改
            </button>
            <small>
              {p.settings.model ? '发给模型前可核对内容' : '需配置模型，未连接时可用离线建议'}
            </small>
          </div>
        </Coach>
      </div>
      {report && (
        <>
          <WritingReport report={report} revise={revise} />
          {checked?.recorded && <p className="small muted">已加入错题本和复习卡。修改后可重新提交。</p>}
          {complete && (
            <p className="self-instruction">
              <NotebookPen size={18} />
              {report.allowSelf
                ? '用了其他说法？请先核对题目要求，再记录练习。'
                : '请对照参考表达，自行核对意思后再记录。'}
            </p>
          )}
          <div className="row wrap">
            <button className="btn secondary" onClick={() => revise()}>
              <RotateCcw />
              继续修改
            </button>
            {complete && (
              <button className="btn primary" onClick={finish}>
                {type === '作文' || report.allowSelf ? '自评后记录练习' : '完成，继续'} <ArrowRight />
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}
