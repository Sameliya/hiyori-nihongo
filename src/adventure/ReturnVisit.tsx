import { activityLabel } from '../lib/feedbackLabels'
import { readRecord } from '../lib/domains'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, Mail, NotebookPen, RotateCcw } from 'lucide-react'
import { useApp, dayPath } from '../lib/app'
import { dayLabel } from '../lib/course'
import { stationPlace, stationTitle, taskLabel } from '../station/terminology'
import { useLesson } from '../lib/resources'
import { shuffle } from '../lib/exam'
import { normalize } from '../lib/japanese'
import { firstTripNote, visitPlan } from './visitPlan'
import { pageArt } from '../story/chapters'
import { KanaPad } from '../ui/KanaPad'
import { AudioButton } from '../ui/AudioButton'
import { Japanese } from '../ui/Japanese'
import { Picture } from '../ui/Loading'
import { useLocalLessons } from './Atlas'
import { assess, heardAgain, matches, memoryKey, recalls, type Recall, type Mark } from './memory'
import { echoAnswer } from './readings'
import { journalDay } from './route'
import './visits.css'

const clock = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
export function ReturnVisit({ source, photo = false }: { source?: number; photo?: boolean }) {
  const { p, go } = useApp()
  const origin = source ?? journalDay(p)
  const [now, setNow] = useState(Date.now)
  const { local, online } = useLocalLessons()
  const { pending, completed, delayed, waiting, count, all } = useMemo(() => recalls(p, now), [p, now])
  const [done, setDone] = useState(0)
  const [paused, pause] = useState(false)
  // An offline cold start must mount this component before the cache lookup
  // can run. Suspending on the first uncached lesson would prevent that effect.
  const checking = !online && local === null && pending.length > 0
  const available = pending.filter((c) => (online || local?.has(c.day)) && (!photo || c.day === origin))
  const [group, plan] = useState<number[]>([])
  const chosen = group.map((n) => available.find((c) => c.day === n)).filter((c): c is Recall => !!c)
  const proposal = visitPlan(available, all, origin)
  const active = available.find((c) => c.stage === 'report') ?? chosen[0] ?? proposal[0]
  useEffect(() => {
    if (available.length && !paused && !chosen.length) plan(proposal.map((c) => c.day))
  }, [active?.day, paused, available.length])

  useEffect(() => {
    function tick() {
      setNow(Date.now())
    }
    const refresh = window.setInterval(tick, 15000)
    window.addEventListener('focus', tick)
    return () => {
      clearInterval(refresh)
      window.removeEventListener('focus', tick)
    }
  }, [])
  function next() {
    if (photo) {
      go('photos/' + origin)
      return
    }
    setDone((n) => n + 1)
    if ((done + 1) % 3 === 0) pause(true)
    window.scrollTo(0, 0)
  }
  return (
    <main className="return-visit">
      <nav className="post-nav">
        <button onClick={() => go('journal/' + origin)}>
          <ArrowLeft />
          回到手帐
        </button>
        <button onClick={() => go('adventure/list/' + origin)}>
          沿途委托 <ChevronRight />
        </button>
      </nav>
      <div className="atlas-heading">
        <h1>旅途回访</h1>
        <span>
          {photo
            ? '照片背面'
            : active && !paused
              ? '本组第 ' + ((done % 3) + 1) + ' 题'
              : '还有 ' + pending.length + ' 站'}
        </span>
      </div>
      {checking ? (
        <p className="visit-paper" role="status">
          正在查找离线课件
        </p>
      ) : active && !paused ? (
        <>
          {online && (
            <div className="visit-memento">
              <Picture image={pageArt(active.day)} alt={dayLabel(active.day) + '的旧照片'} />
              <div>
                <b>{stationTitle(active.day)}</b>
                <small>{firstTripNote(all.get(active.day))}</small>
              </div>
            </div>
          )}
          <Visit key={active.day + '-' + active.index} card={active} next={next} />
        </>
      ) : (
        <section className="visit-paper stack">
          <Picture image="letter-haru" className="visit-haru" alt="小晴" />
          <h2>
            {active
              ? '本组已完成'
              : !count
                ? '小晴在博多等你'
                : pending.length && !online
                  ? '请先下载回访课件'
                  : done > 0
                    ? '今天的回访已完成'
                    : '还没有新的回访'}
          </h2>
          {!count ? (
            <p>先送回车票。过几站，小晴会换个场景再问你一次。</p>
          ) : !active && pending.length > 0 && !online ? (
            <p>回访题还没下载。联网后可继续，也可以先下载对应地区的课件。</p>
          ) : (
            <p>每站回访两次，先选答案，再自己填空。答错可当场订正，稍后再试。</p>
          )}
          {active ? (
            <>
              <button className="btn primary" onClick={() => go('journal/' + origin)}>
                回到{dayLabel(origin)} <ArrowRight />
              </button>
              <button
                className="link"
                onClick={() => {
                  plan([])
                  pause(false)
                }}
              >
                继续回访 <ArrowRight />
              </button>
            </>
          ) : (
            <button
              className="btn primary"
              onClick={() => go(count ? 'adventure/list/' + origin : 'adventure/1')}
            >
              {count ? '继续旅程' : taskLabel(1)} <ArrowRight />
            </button>
          )}
        </section>
      )}
      <section className="visit-report">
        <h2 className="wash-title">回访记录</h2>
        <p>{completed} 站已完成两次回访</p>
        <p>
          {delayed.length
            ? '隔日新题答对 ' + delayed.filter((t) => t.firstHit).length + '/' + delayed.length + ' 题'
            : '暂无隔日首答记录'}
        </p>
        <small>只统计距上次练习满 24 小时后的新题首答。提前作答、订正和重做不计入。</small>
      </section>
      {waiting.length > 0 && (
        <section className="visit-report">
          <h2 className="wash-title">下次回访</h2>
          <ol className="visit-schedule">
            {waiting.slice(0, 5).map((c) => (
              <li key={c.day}>
                <div>
                  <strong>{stationTitle(c.day)}</strong>
                  <span>{c.stamps[c.index] ? '再试一次' : c.index ? '填空' : '选择'}</span>
                </div>
                <p>
                  {clock.format(c.readyAt)}
                  {c.stations > 0 && c.stations <= 100 - count && c.readyAt > c.earliest
                    ? ' 或再走完 ' +
                      c.stations +
                      ' 个新站' +
                      (c.earliest > now ? '（最早 ' + clock.format(c.earliest) + '）' : '')
                    : ''}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </main>
  )
}

function Visit({ card, next }: { card: Recall; next: () => void }) {
  const { p, go, confirm, locked } = useApp()
  const d = useLesson(card.day)
  const q = (d.trip?.echoes ?? d.echoes)![card.index]
  const raw = readRecord(p, memoryKey(d.day))
  const [busy, wait] = useState(false)
  const [input, set] = useState('')
  const [message, notify] = useState<'' | 'mismatch' | 'changed'>('')
  const status = useRef<HTMLDivElement>(null)
  const warning = useRef<HTMLParagraphElement>(null)
  const response = card.stage === 'report' ? card.stamps[card.index] : null
  const answer = response?.hit ? echoAnswer(q, response.last) : undefined
  const choices = q.distractors ? [q.accept[0], ...q.distractors] : null
  const [before, after] = q.line.split('＿＿')
  const old = card.stamps[card.index]
  const order = choices ? shuffle(choices.length, p.created + card.day * 31 + (old?.tries ?? 0) * 97) : []
  useEffect(() => {
    if (response) status.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [response?.last, response?.corrected])
  useEffect(() => {
    if (message) warning.current?.scrollIntoView({ block: 'center', behavior: 'instant' })
  }, [message])
  async function act(action: Mark) {
    if (busy || locked) return
    if (action.kind === 'fix' && !matches(q, action.text)) {
      notify('mismatch')
      return
    }
    wait(true)
    let applied = false
    const saved = await confirm((s) => {
      applied = assess(s, d, raw, card.index, action)
    })
    wait(false)
    if (!saved) return
    if (!applied) {
      notify('changed')
      return
    }
    set('')
    notify('')
    if (action.kind === 'close') next()
  }
  const write = (fix: boolean) => (
    <form
      className="visit-form"
      onSubmit={(e) => {
        e.preventDefault()
        void act({ kind: fix ? 'fix' : 'respond', text: input })
      }}
    >
      <input
        disabled={busy || locked}
        aria-label={fix ? '订正内容' : '补全空白'}
        aria-invalid={message === 'mismatch'}
        aria-describedby={message === 'mismatch' ? 'visit-correction' : undefined}
        lang="ja"
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        maxLength={64}
        placeholder={fix ? '再写一遍' : '用日语填空'}
        value={input}
        onChange={(e) => {
          set(e.target.value)
          notify('')
        }}
      />
      <button className="btn primary" disabled={busy || locked || !normalize(input)}>
        {fix ? '订正' : '交给小晴'}
      </button>
      {message === 'mismatch' && (
        <p ref={warning} role="alert" id="visit-correction" className="warning">
          请对照上面的句子，只填空白处。
        </p>
      )}
      <KanaPad
        value={input}
        change={(v) => {
          set(v)
          notify('')
        }}
        disabled={busy || locked}
        limit={64}
      />
    </form>
  )
  return (
    <section className="visit-paper stack">
      <div className="visit-origin">
        <Mail size={18} />
        {stationPlace(d.day)} {dayLabel(d.day)}
        <span>{old && !response ? '再试一次' : card.index ? '填空' : '选择'}</span>
      </div>
      <h2>{activityLabel(q.prompt)}</h2>
      <p className="visit-sentence" lang="ja">
        {before}
        <strong>{response ? (answer ?? q.accept[0]) : '＿＿'}</strong>
        {after}
      </p>
      {response ? (
        <div ref={status} className="visit-feedback stack">
          <div className={'feedback ' + (response.hit ? 'good' : 'warn')} role="status">
            <strong>
              {response.hit
                ? response.tries === 1
                  ? '首次答对'
                  : '这次答对了'
                : '你的答案是「' + response.last + '」'}
            </strong>
            <p>{q.why}</p>
          </div>
          {!response.hit && !response.corrected && (
            <>
              <small>请重新填空，也可用假名。订正会单独保存，稍后再试。</small>
              {write(true)}
            </>
          )}
          {response.corrected && (
            <p className="good" role="status">
              已保存订正，下次再试。
            </p>
          )}
          <button
            className="btn primary"
            disabled={busy || locked}
            onClick={() => void act({ kind: 'close' })}
          >
            {response.hit || response.corrected ? '收进手帐' : '先留到下次'} <ArrowRight />
          </button>
          <details className="visit-source">
            <summary>
              <BookOpen />
              查看本站例句
            </summary>
            <p>
              <Japanese text={d.grammar.example} day={d.day} />
            </p>
            <p>{d.grammar.zh}</p>
            <AudioButton label="听例句" text={d.grammar.example} speed={p.speed} />
            <button className="link" onClick={() => go(dayPath(d.day))}>
              {stationTitle(d.day)} <ChevronRight />
            </button>
          </details>
          <small>
            {response.tries > 1 ? '重做' : heardAgain(response, card.firstAt) ? '隔日首答' : '提前回访'}
            ，首次{response.firstHit ? '答对' : '答错'}
          </small>
        </div>
      ) : choices ? (
        <div className="visit-choices">
          {order.map((i) => (
            <button
              key={i}
              className="btn secondary"
              lang="ja"
              disabled={busy || locked}
              onClick={() => void act({ kind: 'respond', text: choices[i] })}
            >
              {choices[i]}
            </button>
          ))}
        </div>
      ) : (
        <div className="stack">
          {write(false)}
          <small>
            <NotebookPen size={14} />
            平假名和片假名均可
          </small>
        </div>
      )}
      {message === 'changed' && (
        <p ref={warning} role="alert" className="warning">
          回访进度已更新，请重新作答。
        </p>
      )}
      {!response && old && (
        <small>
          <RotateCcw size={14} />
          这次试试不看例句
        </small>
      )}
    </section>
  )
}
