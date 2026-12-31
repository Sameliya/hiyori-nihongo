import { activityLabel } from '../lib/feedbackLabels'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookMarked,
  ChevronRight,
  Clock3,
  Eye,
  Flag,
  History,
  Library,
  RotateCcw,
  MessageCircleQuestion,
} from 'lucide-react'
import { State, type Grade } from 'ts-fsrs'
import { scheduledCard, onePerTopic } from '../knowledge/schedule'
import { repairAnswer, selectAnswer } from '../records/answers'
import { examSource, sourceOf, remedialPath } from '../study/progress'
import { useApp, cx, dayPath } from '../lib/app'
import { repairedClue } from '../lib/closeReading'
import { stationLabel, stationTitle } from '../station/terminology'
import { useLesson, loadLesson, directory } from '../lib/resources'
import { workshopName, workshopOrigin } from '../lib/workshops'
import { Loading } from '../ui/Loading'
import {
  errors,
  plan,
  reviewCard,
  wordCue,
  recall,
  nextCard,
  type Flash,
  enqueue,
  logEvent,
  mistake,
  fix,
  finishStep,
  reconcileQuestion,
  type Mistake,
} from '../lib/profile'
import { AudioButton } from '../ui/AudioButton'
import { compareText } from '../lib/japanese'
import { shuffle } from '../lib/exam'
import { nextReviewSeed, reviewSeed } from '../lib/reviewOrder'
import { AudioSequence } from '../ui/AudioSequence'
import { listeningPaper, ReviewListening } from '../ui/ReviewListening'
import { notify } from '../lib/storage'
import { checkForCard, priorityChecks, type CheckTask } from '../today/plan'
import { usePriorityChecks } from '../today/useToday'
import { checkpointPath } from '../checkpoint/engine'
import { OutputTask } from '../ui/Output'
function delay(ms: number) {
  const min = Math.max(1, Math.round(ms / 60000))
  return min < 60
    ? min + ' 分钟'
    : min < 1440
      ? Math.round(min / 60) + ' 小时'
      : min < 43200
        ? Math.round(min / 1440) + ' 天'
        : Math.round(min / 43200) + ' 个月'
}
const labels = ['忘记', '困难', '记住', '轻松']
// Filtering and saved workshop identifiers retain the original name.
const workshopTitle = (name: string) => (name === '同形异义' ? '中日同形词' : name)
function PriorityCheck({ task }: { task: CheckTask }) {
  const { go } = useApp()
  const what = task.phase === 'week' ? '七日测' : '隔日测'
  return (
    <section className="soft review-priority">
      <p>
        {stationLabel(task.day)}的{what}已开放。独立作答后，相关卡片会重新显示。
      </p>
      <button className="link" onClick={() => go(checkpointPath(task.day, task.phase))}>
        先做{what} <ArrowRight />
      </button>
    </section>
  )
}
export function ReviewPage({ book = false, subject }: { book?: boolean; subject?: string }) {
  const { p, go, open, commit, confirm, draft } = useApp()
  const todayLesson = directory[p.day - 1]
  const [filter, setFilter] = useState(
    subject === 'sound' ? '汉字音读' : subject === 'meaning' ? '同形异义' : '全部',
  )
  const [now, setTime] = useState(Date.now())
  const [deck, setDeck] = useState<{ id: string; reps: number; due: string }[]>([])
  const [index, at] = useState(0)
  const [visible, flip] = useState(false)
  const [finished, setFinished] = useState(false)
  const [hits, setHits] = useState(0)
  const start = useRef(Date.now())
  const rated = useRef('')
  const [submitting, submit] = useState(false)
  const [free, setFree] = useState(false)
  useEffect(() => {
    const timer = setInterval(() => setTime(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [])
  const pending = usePriorityChecks()
  const pool = Object.values(p.cards).map((c) => scheduledCard(p, c))
  const [tag, setTag] = useState('')
  const tags = [...new Set(Object.values(p.items).flatMap((i) => i.tags))]
  const search = book ? p.drafts['queue:query'] || '' : ''
  const category = (c: Flash) => {
    if (filter !== '全部' && c.kind !== filter && workshopName(c.id) !== filter) return false
    const item = p.items[c.id]
    if (tag && !item?.tags.includes(tag)) return false
    if (!book) return true
    const selected = p.drafts['queue:kind']
    return (
      item &&
      (selected === '星标' ? item.fav : selected === item.kind) &&
      [item.front, item.back, ...item.tags].some((s) => s.toLowerCase().includes(search.toLowerCase()))
    )
  }
  const eligible = pool.filter(category)
  let reserved: CheckTask | undefined
  const filtered = eligible
    .filter((card) => {
      const check = checkForCard(pending, card)
      if (!check) return true
      if (!reserved || check.at < reserved.at) reserved = check
      return false
    })
    .sort((a, b) => a.memory.due.localeCompare(b.memory.due))
  // Filter before de-duplicating. A hidden error-card alias must never hide
  // a due grammar card when a learner explicitly chose the grammar tab.
  const dueNow = onePerTopic(
    filtered
      .filter((c) => Date.parse(c.memory.due) <= now)
      .sort(
        (a, b) =>
          Number(b.kind === '错题') - Number(a.kind === '错题') ||
          Number(a.memory.state === 0) - Number(b.memory.state === 0) ||
          a.memory.due.localeCompare(b.memory.due),
      ),
  )
  const tip = plan(p)
  const topic = filter === '汉字音读' ? 'sound' : filter === '同形异义' ? 'meaning' : ''
  const issue = topic ? errors(p).find((m) => workshopOrigin(m.id)?.kind === topic) : tip.weak.focus
  const origin = workshopOrigin(issue?.id || '')
  const groupSize = Math.min(tip.load, filtered.length)
  const advice = origin
    ? '先订正' +
      workshopTitle(origin.label) +
      '里的「' +
      origin.term +
      '」。' +
      (groupSize > 1 ? '先练 ' + groupSize + ' 张卡。' : '听完范读，再自己说一次。')
    : topic
      ? filtered.length
        ? '想好答案再翻面。不确定时，可以重听例句。'
        : '在专项练习里选词，点「加入复习」。'
      : tip.advice.replaceAll('同形异义', '中日同形词')
  const goBack = () => {
    if (origin) {
      draft(origin.setting, origin.term)
      go(origin.route)
      return
    }
    if (topic) {
      go(topic === 'sound' ? 'sound-laws' : 'contrast')
      return
    }
    go(dayPath(tip.day, { 听力: 1, 口语: 2, 阅读: 3, 写作: 4, 语法: 0, 词汇: 0 }[tip.weak.skill]))
  }
  const raw = p.cards[deck[index]?.id]
  const current = raw && scheduledCard(p, raw)
  const held = current && checkForCard(pending, current)
  const updatedElsewhere =
    !!deck[index] &&
    (!current || current.memory.reps !== deck[index].reps || current.memory.due !== deck[index].due)
  const source = current?.kind === '错题' ? p.mistakes[current.id.slice(4)] : undefined
  const paper = listeningPaper(source)
  const originExam = examSource(source)
  const next = filtered[0]
  const hasDeck = deck.length > 0
  function begin(cards: Flash[], practice = false) {
    setTime(Date.now())
    setFree(practice)
    setDeck(onePerTopic(cards).map((c) => ({ id: c.id, reps: c.memory.reps, due: c.memory.due })))
    at(0)
    flip(false)
    setFinished(false)
    setHits(0)
    start.current = Date.now()
    rated.current = ''
  }
  function advance(recalled: boolean) {
    const when = Date.now()
    setTime(when)
    start.current = when
    flip(false)
    if (recalled) setHits((n) => n + 1)
    if (index + 1 >= deck.length) setFinished(true)
    else at(index + 1)
  }
  // A successful correction in the error book already scheduled this exact card.
  // Another tab may also have finished it while the back was open.
  useEffect(() => {
    const id = deck[index]?.id
    if (!id || finished || !updatedElsewhere || rated.current === id) return
    rated.current = id
    advance(false)
  }, [deck, index, updatedElsewhere, finished])
  async function rate(g: Grade) {
    if (!current || !visible || submitting || rated.current === current.id || updatedElsewhere) return
    rated.current = current.id
    submit(true)
    const when = Date.now()
    const seconds = Math.max(0, (when - start.current) / 1000)
    let accepted = false
    let expired: CheckTask | undefined
    // Compare again while holding the shared save lock. Another tab may
    // have just submitted the same word in a different exercise.
    const ok = await confirm((s) => {
      const persisted = s.cards[current.id]
      const memory = persisted && scheduledCard(s, persisted).memory
      if (!memory || memory.reps !== deck[index].reps || memory.due !== deck[index].due) return
      expired = checkForCard(priorityChecks(s, Date.now()).pending, persisted)
      if (expired) return
      if (free)
        logEvent(s, 'drill:' + current.id, current.skill, g > 1, 0, current.day, '温习', seconds, when)
      else reviewCard(s, current.id, g, seconds, when)
      accepted = true
    })
    submit(false)
    if (!ok) {
      rated.current = ''
      return
    }
    if (expired) {
      rated.current = ''
      reset()
      notify('先完成本站检验，再复习这张卡。')
      return
    }
    advance(accepted && g > 1)
  }
  async function seed() {
    const d = await loadLesson(p.day).catch(() => null)
    if (!d) {
      notify('本站内容尚未下载。请联网后添加词卡。')
      return
    }
    const cues = d.words.slice(0, tip.load).map((w) => wordCue(w, d.day))
    commit((s) => cues.forEach((c) => enqueue(s, c)))
    setFilter('全部')
    setTime(Date.now())
    notify('已添加「' + stationTitle(d.day) + '」的 ' + cues.length + ' 张词卡。')
  }
  function reset() {
    setTime(Date.now())
    setFinished(false)
    setDeck([])
  }
  return (
    <div className="review stack narrow">
      <div className="page-title">
        <div>
          <h1>全部复习卡</h1>
        </div>
        <div className="row wrap">
          <button className="btn secondary" onClick={() => open('错题')}>
            <Flag />
            错题本{errors(p).length > 0 ? '（' + errors(p).length + '）' : ''}
          </button>
          <button className="btn secondary" onClick={() => open('收藏')}>
            <BookMarked />
            生词本
          </button>
        </div>
      </div>
      {!hasDeck && (
        <button className="link visit-shortcut" onClick={() => go('today')}>
          回到今日复习 <ChevronRight />
        </button>
      )}
      {finished ? (
        <div className="paper pad stack">
          <h2>本组已完成</h2>
          <p>
            想起 {hits}/{deck.length} 张。
            {free ? '加练不影响复习时间。' : '已根据自评安排下次复习。'}
          </p>
          <div className="row wrap">
            <button className="btn primary" onClick={reset}>
              返回复习卡
            </button>
            <button className="link" onClick={() => go('map')}>
              回到路线 <ArrowRight />
            </button>
          </div>
        </div>
      ) : hasDeck && held ? (
        <div className="paper pad stack">
          <PriorityCheck task={held} />
          <button className="link" onClick={reset}>
            返回复习卡
          </button>
        </div>
      ) : hasDeck && current ? (
        <article className="paper pad stack review-card" key={current.id}>
          <div className="row split wrap">
            <div className="row lesson-no">
              {!originExam && !workshopName(current.id) && (
                <span className="station-no">{String(current.day).padStart(2, '0')}</span>
              )}
              <span>
                {current.kind}
                {'　'}
                {originExam?.label ||
                  workshopTitle(workshopName(current.id)) ||
                  stationTitle(current.day)}
              </span>
            </div>
            <small className="muted">
              第 {index + 1}/{deck.length} 张（{free ? '加练' : '到期复习'}）
            </small>
            <button className="link" disabled={submitting} onClick={reset}>
              结束本组
            </button>
          </div>
          <progress value={index} max={deck.length} />
          <div className="review-face">
            <small>
              {current.kind === '单词'
                ? '先想读音和词义，再翻面。'
                : current.kind === '错题'
                  ? source?.solved
                    ? '上次已订正。这次试着独立作答。'
                    : '先自己答，再去错题本订正。'
                  : '想好答案再翻面。'}
            </small>
            {paper && source ? (
              <Loading>
                <ReviewListening
                  paper={paper}
                  item={source}
                  reveal={visible}
                  seed={reviewSeed(source, p.drafts, current.memory.reps)}
                />
              </Loading>
            ) : (
              <h2
                className={workshopName(current.id) ? 'workshop-prompt prewrap' : ''}
                lang={workshopName(current.id) || current.id.startsWith('snapshot:') ? 'zh-CN' : 'ja'}
              >
                {current.front}
              </h2>
            )}
            {!paper && source?.material && source.skill === '听力' && (
              <AudioSequence lines={source.material.split('\n')} label="重听整段" />
            )}
            {source?.material && (source.skill !== '听力' || visible) && (
              <details className="details review-material">
                <summary>查看材料</summary>
                <p className="passage prewrap" lang="ja">
                  {source.material}
                </p>
              </details>
            )}
            {current.audio &&
              !source?.material &&
              (visible ||
                (!current.id.includes('l1:sound:') &&
                  !current.id.startsWith('snapshot:') &&
                  !current.id.startsWith('press:'))) && (
                <AudioButton text={current.audio} label="听提示" />
              )}
          </div>
          {!visible ? (
            <button
              className="btn primary"
              onClick={() => {
                const check = checkForCard(priorityChecks(p, Date.now()).pending, current)
                if (check) go(checkpointPath(check.day, check.phase))
                else flip(true)
              }}
            >
              <Eye />
              显示答案
            </button>
          ) : (
            <>
              <div className="soft prewrap">
                {current.back}
                {source && (
                  <>
                    <p className="small muted">上次作答　{source.given}</p>
                    <button className="link" onClick={() => open('错题', source.id)}>
                      重新作答 <ChevronRight />
                    </button>
                  </>
                )}
              </div>
              {!updatedElsewhere && (
                <div className="rating" aria-busy={submitting}>
                  {labels.map((l, i) => {
                    const g = (i + 1) as Grade
                    return (
                      <button key={l} disabled={submitting} onClick={() => void rate(g)}>
                        {l}
                        {!free && (
                          <small>{delay(Date.parse(nextCard(current, g).due) - Date.now())}后</small>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}
              <p className="muted small">
                想不起来就选「忘记」。{free ? '加练不影响复习时间。' : '自评会调整复习时间。'}
              </p>
            </>
          )}
        </article>
      ) : (
        <>
          <section className="paper pad stack">
            <div className="row split wrap review-intro">
              {pool.length || topic ? (
                <>
                  <div>
                    <span className="eyebrow">到期卡片</span>
                    <h1>{dueNow.length} 张</h1>
                  </div>
                  <div className="small muted">
                    共 {eligible.length} 张，学过 {eligible.filter((c) => c.memory.reps > 0).length} 张
                  </div>
                </>
              ) : (
                <>
                  <h2>暂时没有要复习的内容</h2>
                  <span className="small muted">
                    {stationLabel(p.day)}　{stationTitle(p.day)}
                  </span>
                </>
              )}
            </div>
            <div className="row wrap tight">
              {[
                '全部',
                '单词',
                '语法',
                '汉字',
                '错题',
                '假名',
                '摘抄',
                ...['汉字音读', '同形异义'].filter(
                  (k) => filter === k || pool.some((c) => workshopName(c.id) === k),
                ),
              ].map((k) => (
                <button
                  key={k}
                  className="chip"
                  aria-pressed={filter === k}
                  onClick={() => {
                    setFilter(k)
                    setTime(Date.now())
                  }}
                >
                  {workshopTitle(k)}
                </button>
              ))}
            </div>
            {book ? (
              <div className="row split wrap soft">
                <b>
                  收藏（{p.drafts['queue:kind']}）{search ? '「' + search + '」' : ''}
                </b>
                <button className="link" onClick={() => go('review')}>
                  查看全部复习卡
                </button>
              </div>
            ) : (
              tags.length > 0 && (
                <label className="row">
                  按标签复习
                  <select value={tag} onChange={(e) => setTag(e.target.value)}>
                    <option value="">全部标签</option>
                    {tags.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
              )
            )}
            {reserved && <PriorityCheck task={reserved} />}
            {dueNow.length ? (
              <div className="row wrap">
                <button className="btn primary" onClick={() => begin(dueNow.slice(0, tip.load))}>
                  <History />
                  开始复习（{Math.min(tip.load, dueNow.length)} 张）
                </button>
                {dueNow.length > tip.load && (
                  <button className="btn secondary" onClick={() => begin(dueNow)}>
                    复习全部到期卡
                  </button>
                )}
              </div>
            ) : filtered.length ? (
              <p>暂时没有要复习的内容。约 {delay(Date.parse(next.memory.due) - Date.now())}后再来。</p>
            ) : reserved ? null : (
              <div className="soft">
                <p>
                  {topic
                    ? '还没有添加「' + workshopTitle(filter) + '」词卡。'
                    : pool.length
                      ? '暂无此类卡片。'
                      : '可以先添加本站的词卡。'}
                </p>
                <div className="row wrap">
                  {topic ? (
                    <button className="btn primary" onClick={goBack}>
                      回到{workshopTitle(filter)}
                    </button>
                  ) : !pool.length ? (
                    <button className="btn primary" onClick={seed}>
                      添加{stationLabel(p.day)}词卡（{Math.min(tip.load, todayLesson.wordCount)} 张）{' '}
                      <ChevronRight />
                    </button>
                  ) : (
                    <button className="link" onClick={() => setFilter('全部')}>
                      查看全部
                    </button>
                  )}
                  <button className="link" onClick={() => open('词典')}>
                    <Library />
                    打开词典
                  </button>
                </div>
              </div>
            )}
            {filtered.length > 0 && (
              <button className="link back" onClick={() => begin(filtered.slice(0, 12), true)}>
                <RotateCcw />
                提前加练（不改复习时间）
              </button>
            )}
          </section>
          <div className="review-advice stack">
            <h3 className="row">
              <MessageCircleQuestion />
              复习建议
            </h3>
            <p>{advice}</p>
            {issue && (
              <div className="row wrap">
                <button className="btn secondary" onClick={() => open('错题', issue.id)}>
                  重做高频错题
                </button>
                <button className="link" onClick={goBack}>
                  {origin ? '回到「' + origin.term + '」' : '回到本站'}
                </button>
              </div>
            )}
            {!issue && topic && filtered.length ? (
              <button className="link back" onClick={goBack}>
                回到{workshopTitle(filter)} <ChevronRight />
              </button>
            ) : (
              <button className="link back" onClick={() => open('伴学', '顾问')}>
                请小晴安排练习（15 分钟） <ChevronRight />
              </button>
            )}
          </div>
          {filtered.length > 0 && (
            <section className="paper pad stack">
              <h3 className="row">
                <Clock3 />
                下次复习时间
              </h3>
              <Schedule rows={filtered} now={now} />
            </section>
          )}
        </>
      )}
    </div>
  )
}
function Schedule({ rows, now }: { rows: Flash[]; now: number }) {
  const [count, setCount] = useState(20)
  return (
    <div className="schedule">
      {rows.slice(0, count).map((c) => (
        <div key={c.id} className="row split">
          <div>
            <span className="badge">{c.kind}</span>
            <b>
              {c.skill === '听力' && c.id.startsWith('err:exam:N')
                ? c.id.split(':').at(-1) + '（听力）'
                : c.front}
            </b>
            <p className="small muted">
              {c.memory.reps
                ? c.kind === '错题' && c.memory.state !== State.Review
                  ? `复习 ${c.memory.reps} 次（待复查）`
                  : `复习 ${c.memory.reps} 次，稳定度 ${c.memory.stability.toFixed(1)} 天，回忆概率约 ${Math.round(recall(c, now) * 100)}%`
                : '首次学习'}
            </p>
          </div>
          <small className={cx(Date.parse(c.memory.due) <= now && 'good')}>
            {Date.parse(c.memory.due) <= now
              ? '已到期'
              : new Date(c.memory.due).toLocaleString('zh-CN', {
                  month: 'long',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
          </small>
        </div>
      ))}
      {rows.length > count && (
        <button className="link" onClick={() => setCount(count + 30)}>
          再显示 30 张
        </button>
      )}
    </div>
  )
}
export function ErrorBook({ query }: { query?: string }) {
  const { p, open } = useApp()
  const [solved, setSolved] = useState(false)
  const [pick, setPick] = useState(query)
  const [term, setTerm] = useState('')
  const all = Object.values(p.mistakes)
  const rows = solved ? all.filter((m) => m.solved).sort((a, b) => b.at - a.at) : errors(p)
  const chosen = all.find((t) => t.id === pick)
  const pending = usePriorityChecks()
  const blocked = (id: string) => {
    const card = p.cards['err:' + id]
    return card && checkForCard(pending, card)
  }
  const held = chosen && blocked(chosen.id)
  const show = rows.filter((m) =>
    blocked(m.id)
      ? !term || stationLabel(m.day).includes(term)
      : [
          m.id,
          m.prompt,
          m.answer,
          m.skill,
          m.why,
          examSource(m)?.label || workshopName(m.id) || stationLabel(m.day),
        ].some((t) => t.includes(term)),
  )
  if (held)
    return (
      <div className="stack">
        <PriorityCheck task={held} />
        <button className="link" onClick={() => setPick(undefined)}>
          全部错题
        </button>
      </div>
    )
  if (chosen)
    return (
      <Loading>
        <Retry key={chosen.id} item={chosen} back={() => setPick(undefined)} />
      </Loading>
    )
  return (
    <div className="stack">
      <div className="segments">
        <button aria-pressed={!solved} onClick={() => setSolved(false)}>
          待订正（{errors(p).length}）
        </button>
        <button aria-pressed={solved} onClick={() => setSolved(true)}>
          已订正（{all.filter((m) => m.solved).length}）
        </button>
      </div>
      <input
        aria-label="筛选错题"
        placeholder="搜题目、答案、专项或站号"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
      />
      {show.length === 0 && (
        <div className="soft">
          <p>
            {term ? '没有找到匹配的题目。' : solved ? '暂无已订正的题目。' : '暂时没有待订正的错题。'}
          </p>
        </div>
      )}
      {show.map((m) => (
        <button className="error-item" key={m.id} onClick={() => setPick(m.id)}>
          <span>
            {examSource(m)?.label || workshopTitle(workshopName(m.id)) || stationLabel(m.day)}（{m.skill}
            ，错 {m.count} 次）
          </span>
          <b>
            {blocked(m.id)
              ? '先完成本站检验'
              : listeningPaper(m)
                ? m.id.split(':').at(-1) + '（听力）'
                : activityLabel(m.prompt)}
          </b>
          <span>
            {m.solved ? '回看' : '重新作答'} <ChevronRight />
          </span>
        </button>
      ))}
      <button className="link" onClick={() => open('伴学', '诊断')}>
        分析近期错误 <ArrowRight />
      </button>
    </div>
  )
}
function Retry({ item: m, back }: { item: Mistake; back: () => void }) {
  const followup = sourceOf(m)
  const { p, commit, open, go } = useApp()
  const [result, setResult] = useState('')
  const [v, setValue] = useState('')
  const [show, setShow] = useState(false)
  // Keep the question's original numbering while showing feedback. A wrong
  // answer updates the saved timestamp before the feedback is dismissed.
  const [seed, setSeed] = useState(() => reviewSeed(m, p.drafts))
  const order = shuffle(m.options?.length ?? 0, seed)
  const output = m.id.startsWith('output:') ? m.id.split(':').at(-1) : ''
  const isListening = m.skill === '听力' && m.material
  const paper = listeningPaper(m)
  const d = workshopOrigin(m.id) || m.id.startsWith('exam:') ? null : useLesson(m.day)
  function restart() {
    let next: number | undefined
    const saved = commit((s) => {
      const current = s.mistakes[m.id]
      if (!current || current.solved || current.at !== m.at) return
      next = nextReviewSeed(current, s.drafts, seed)
    })
    if (!saved || next == null) return
    setSeed(next)
    setResult('')
    setShow(false)
  }
  function answer(value: string) {
    if (!value.trim()) return
    const w = p.cards['word:' + m.audio]
    const ok = m.options
      ? value === m.answer
      : compareText(
          value,
          m.answer,
          w?.audio === m.audio && m.audio?.includes('・') ? m.audio.split('・').at(-1) : undefined,
        ).exact
    commit((s) => {
      if (s.mistakes[m.id]?.solved || s.mistakes[m.id]?.at !== m.at) return
      logEvent(s, 'retry:' + m.id, m.skill, ok, 4, m.day)
      if (ok) {
        fix(s, m.id)
        const quiz = d?.quiz.findIndex((q) => q.id === m.id) ?? -1
        if (d && quiz >= 0) reconcileQuestion(s, d, quiz, true)
        if (d) repairedClue(s, d, m.id)
        if (d && /^(?:listen|gap):/.test(m.id)) finishStep(s, d, '听力')
        if (m.id.startsWith('side:')) {
          if (!repairAnswer(s, m.id)) selectAnswer(s, m.id, 0)
          logEvent(s, m.id, '阅读', true, 25, m.day, '练习', 0, Date.now(), 'retry')
        }
      } else mistake(s, { ...m, given: value })
    })
    setShow(true)
    setResult(ok ? '已订正，约 1 分钟后复习。' : '这次没答对，看提示后再试。')
  }
  return (
    <div className="stack">
      <div className="row split">
        <button className="link" onClick={back}>
          ‹ 全部错题
        </button>
        <span>
          {examSource(m)?.label || workshopTitle(workshopName(m.id)) || stationLabel(m.day)}（{m.skill}
          ，错 {m.count} 次）
        </span>
      </div>
      {paper ? (
        <ReviewListening
          key={seed}
          seed={seed}
          paper={paper}
          item={m}
          reveal={show || m.solved}
          retry={{
            answer,
            review: () => setShow(true),
            corrected: !!result && m.solved,
            reset: restart,
          }}
        />
      ) : (
        <>
          {m.material && (!isListening || show || m.solved) && (
            <div lang="ja" className="passage prewrap">
              {m.material}
            </div>
          )}
          {isListening ? (
            <AudioSequence lines={m.material!.split('\n')} label="重听题目" />
          ) : (
            m.audio &&
            !output &&
            (!m.id.startsWith('l1:sound:') || show || m.solved) && (
              <AudioButton text={m.audio} label="听提示" />
            )
          )}
          <h3>{activityLabel(m.prompt)}</h3>
          {!m.solved &&
            (!output ? (
              m.options ? (
                <div className="answer-grid">
                  {order.map((i, j) => (
                    <button
                      className="answer"
                      key={i}
                      disabled={show}
                      onClick={() => answer(m.options![i])}
                    >
                      <b>{j + 1}</b>
                      {activityLabel(m.options![i])}
                    </button>
                  ))}
                </div>
              ) : (
                <>
                  <input
                    value={v}
                    maxLength={500}
                    aria-label="重做答案"
                    placeholder="重新输入答案"
                    onChange={(e) => setValue(e.target.value)}
                  />
                  <button className="btn primary" disabled={!v.trim()} onClick={() => answer(v)}>
                    检查答案
                  </button>
                </>
              )
            ) : (
              d && <OutputTask d={d} type={output as '造句'} next={back} />
            ))}
        </>
      )}
      {result && (
        <b className={m.solved ? 'good' : 'warning'} role="status">
          {result}
        </b>
      )}
      {!paper && !show && !m.solved && (
        <button className="link" onClick={() => setShow(true)}>
          查看上次作答与错因
        </button>
      )}
      {(show || m.solved) && (
        <div className="soft">
          <p>上次作答　{m.options ? activityLabel(m.given) : m.given}</p>
          {!paper && (
            <>
              <p>参考答案　{activityLabel(m.answer)}</p>
              <p>{m.why}</p>
              {!m.solved && m.options && (
                <button className="btn primary" onClick={restart}>
                  重新作答
                </button>
              )}
            </>
          )}
        </div>
      )}
      {followup && (show || m.solved) && (
        <button
          className="btn secondary"
          onClick={() => go(remedialPath(followup.id, followup.question))}
        >
          {followup.question <= 45
            ? '换个场景再答'
            : followup.question <= 71
              ? '找原文依据'
              : '重听关键句'}
          <ChevronRight />
        </button>
      )}
      {(!paper || show || m.solved) && (
        <button
          className="link"
          onClick={() =>
            open('伴学', '诊断', m.prompt + '\n我的误答 ' + m.given + '\n参考 ' + m.answer, m.day)
          }
        >
          <MessageCircleQuestion />
          请小晴讲解这道题
        </button>
      )}
    </div>
  )
}
