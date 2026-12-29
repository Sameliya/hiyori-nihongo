import { readRecord } from '../lib/domains'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Eye,
  History,
  PackageOpen,
  Square,
  Volume2,
} from 'lucide-react'
import { useApp, cx } from '../lib/app'
import { wordId, dayLabel } from '../lib/course'
import { catalog, directory, useMailbag } from '../lib/resources'
import { play, stop, useAudio } from '../lib/voice'
import { useLocalLessons } from '../adventure/Atlas'
import { newSeed } from '../adventure/session'
import { journalDay } from '../adventure/route'
import { useActionView } from '../ui/useActionView'
import { Picture } from '../ui/Loading'
import { Flipbook } from '../ui/Flipbook'
import { AudioButton } from '../ui/AudioButton'
import { KanaPad } from '../ui/KanaPad'
import { Downloads } from '../ui/Downloads'
import { Pronounced } from '../ui/Japanese'
import {
  officeKey,
  officePage,
  options,
  delivery,
  post,
  needsAudio,
  reading,
  finished,
  readOffice,
  dueAt,
  roundSize,
  type Round,
  type Move,
  type Office,
} from './game'
import type { Mailbag, MailWord } from './types'
import './postoffice.css'

type Send = (action: Move) => Promise<boolean>
const colors = ['红色山峰', '蓝色海浪', '黄色花朵']
const time = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
export function PostOffice({ source }: { source?: number }) {
  const { p, go } = useApp()
  const last = Number(p.drafts[officePage])
  const day = source ?? (Number.isInteger(last) && last > 0 && last <= 100 ? last : journalDay(p))
  const { local, online } = useLocalLessons('bag')
  const checking = !online && local === null
  const alternate =
    local && !local.has(day)
      ? local.has(last)
        ? last
        : [...local].sort((a, b) => Math.abs(a - day) - Math.abs(b - day))[0]
      : undefined
  return (
    <main className="office narrow">
      <nav className="post-nav">
        <button onClick={() => go('journal/' + day)}>
          <ArrowLeft />
          回到手帐
        </button>
        <button onClick={() => go('review')}>
          去复习 <ChevronRight />
        </button>
      </nav>
      <div className="office-title">
        <h1>车站小邮局</h1>
        <select
          aria-label="选择词袋"
          value={day}
          disabled={checking || local?.size === 0}
          onChange={(e) => go('office/' + e.target.value)}
        >
          {directory.map((d) => (
            <option key={d.day} value={d.day} disabled={!!local && !local.has(d.day)}>
              {dayLabel(d.day)} · {d.title}
              {local && !local.has(d.day) ? '（未存）' : ''}
            </option>
          ))}
        </select>
      </div>
      {checking ? (
        <p className="office-paper" role="status">
          正在查找本机的词袋…
        </p>
      ) : local && !local.has(day) ? (
        <section className="office-paper stack">
          <h2>第 {day} 站的词袋还没保存</h2>
          <p>
            {alternate
              ? '现在离线。可以从上方选择已经存好的词袋。'
              : '联网后再打开小邮局。出发前点「保存本袋和录音」，就能离线投递。'}
          </p>
          {alternate && (
            <button className="btn primary" onClick={() => go('office/' + alternate)}>
              打开第 {alternate} 站的词袋 <ArrowRight />
            </button>
          )}
        </section>
      ) : (
        <AtStation day={day} key={day} />
      )}
    </main>
  )
}

function AtStation({ day }: { day: number }) {
  const { p, go, confirm, locked, open } = useApp()
  const bag = useMailbag(day)
  const raw = readRecord(p, officeKey(day))
  const office = useMemo(() => readOffice(raw, bag), [raw, bag])
  const [busy, wait] = useState(false)
  const [problem, warn] = useState('')
  const [now, refresh] = useState(Date.now)
  const onEnter = useRef(!office?.round || !finished(office.round))
  const r = office?.round
  const roundDone = r && finished(r)
  useEffect(() => {
    function tick() {
      refresh(Date.now())
    }
    const clock = window.setInterval(tick, 30000)
    window.addEventListener('focus', tick)
    return () => {
      clearInterval(clock)
      window.removeEventListener('focus', tick)
      stop()
    }
  }, [])
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    return () => stop()
  }, [r?.seed, r?.results.length])
  async function send(action: Move) {
    if (busy || locked) return false
    wait(true)
    let ok = false
    const saved = await confirm((draft) => {
      ok = post(draft, bag, raw, action)
    })
    wait(false)
    if (action.type === 'begin') onEnter.current = true
    if (action.type === 'next') refresh(Date.now())
    warn(saved && !ok ? '这一袋刚刚有变化，请按最新进度继续。' : '')
    return ok && saved
  }
  if (!office)
    return (
      <section className="office-paper stack">
        <p>这一站的词袋记录损坏，其他站仍可用。原进度已保留。</p>
        <button className="btn secondary" onClick={() => open('存档')}>
          备份与恢复
        </button>
      </section>
    )
  const blocked = busy || locked
  return (
    <>
      {problem && (
        <p role="alert" className="feedback warn">
          {problem}
        </p>
      )}
      {!r ? (
        <Lobby bag={bag} state={office} now={now} blocked={blocked} send={send} />
      ) : roundDone ? (
        <Receipt
          bag={bag}
          state={office}
          r={r}
          now={now}
          blocked={blocked}
          send={send}
          animate={onEnter.current}
        />
      ) : (
        <Counter key={r.seed + '-' + r.results.length} bag={bag} r={r} send={send} blocked={blocked} />
      )}
      {!r || roundDone ? (
        <div className="office-links">
          <Downloads day={day} compact bag />
          <button className="link" onClick={() => go('typecase/' + day)}>
            去隔壁活字房排字 <ChevronRight size={17} />
          </button>
          <button className="link" onClick={() => go('adventure/' + day)}>
            第 {day} 站委托 <ChevronRight size={17} />
          </button>
        </div>
      ) : null}
    </>
  )
}
function Lobby({
  bag,
  state,
  now,
  blocked,
  send,
}: {
  bag: Mailbag
  state: Office
  now: number
  blocked: boolean
  send: Send
}) {
  const { p, go } = useApp()
  const { unused, due, known } = options(bag, state.ledger, now, p)
  const summary = useMemo(() => {
    let total = 0,
      visited = 0,
      checked = 0,
      hits = 0,
      ready = 0
    const open: { day: number; ongoing: boolean; count: number }[] = []
    for (const [i, meta] of catalog.voice.mailbags.entries()) {
      const day = i + 1
      total += meta.count
      const item = readOffice(readRecord(p, officeKey(day)))
      if (!item) continue
      const marks = Object.values(item.ledger)
      visited += marks.length
      checked += marks.filter((m) => m.lastHit !== undefined).length
      hits += marks.filter((m) => m.lastHit).length
      const count = Object.entries(item.ledger).filter(([id, m]) => dueAt(m, p, id) <= now).length
      ready += count
      const ongoing = !!item.round && !finished(item.round)
      if (day !== bag.day && (ongoing || count > 0)) open.push({ day, ongoing, count })
    }
    open.sort((a, b) => Number(b.ongoing) - Number(a.ongoing) || a.day - b.day)
    return { total, visited, checked, hits, ready, open }
  }, [p, now, bag.day])
  const start = (mode: Round['mode']) => void send({ type: 'begin', mode, seed: newSeed() })
  const next = known.length
    ? Math.min(...known.map((w) => dueAt(state.ledger[wordId(w)], p, wordId(w))))
    : 0
  const current = unused.slice(0, roundSize)
  return (
    <>
      <section className="office-paper stack">
        <Picture image="office-counter" className="post-counter" alt="小晴守着红、蓝、黄三个投递口" />
        <div className="row split wrap">
          <h2>
            {due.length
              ? '有 ' + due.length + ' 个词又寄来了'
              : unused.length
                ? '今天寄哪几个词？'
                : '这一袋已送达'}
          </h2>
          <small>
            {known.length} / {bag.words.length} 词
          </small>
        </div>
        {due.length > 0 && (
          <button className="btn primary" disabled={blocked} onClick={() => start('return')}>
            先回忆 {Math.min(roundSize, due.length)} 个旧词 <History />
          </button>
        )}
        {current.length > 0 ? (
          <>
            <p>听见一个词，把信投到对应的格子里。下一趟换你写读音。</p>
            <div className="delivery-preview">
              {current.map((w) => (
                <div key={wordId(w)}>
                  <span lang="ja">{w.term}</span>
                  <small>{w.origin}</small>
                </div>
              ))}
            </div>
            <button
              className={'btn ' + (due.length ? 'secondary' : 'primary')}
              disabled={blocked}
              onClick={() => start('new')}
            >
              投递 {current.length} 个新词 <ArrowRight />
            </button>
          </>
        ) : (
          <button
            className="btn secondary"
            disabled={blocked}
            onClick={() => go('office/' + (bag.day === 100 ? 1 : bag.day + 1))}
          >
            换一袋
            <ArrowRight />
          </button>
        )}
        {!due.length && known.length > 0 && (
          <>
            <p className="muted small">下次回投　{time.format(next)}</p>
            <button className="link" disabled={blocked} onClick={() => start('practice')}>
              提前练旧词
            </button>
          </>
        )}
      </section>
      <section className="office-paper stack">
        <h2 className="wash-title">寄过的词</h2>
        <div className="row split wrap">
          <p>
            全程已寄 {summary.visited} / {summary.total} 词
          </p>
          <span>到期 {summary.ready} 词</span>
        </div>
        <progress max={summary.total} value={summary.visited} aria-label="已投递词数" />
        <p>
          {summary.checked
            ? '隔日再写，最近一次没看提示就写对 ' + summary.hits + ' / ' + summary.checked + ' 词。'
            : '第一次送达后，隔天先写读音，再听词投递。'}
        </p>
        <small>课内、课文补充和扩充词按词形与读音去重。扩充词按使用频率分配。</small>
        {summary.open.slice(0, 4).map((o) => (
          <button key={o.day} className="link" onClick={() => go('office/' + o.day)}>
            {dayLabel(o.day)} · {o.ongoing ? '继续投递' : o.count + ' 词到期'} <ChevronRight size={17} />
          </button>
        ))}
      </section>
    </>
  )
}

type CounterProps = { bag: Mailbag; r: Round; send: Send; blocked: boolean }
function Counter({ bag, r, send, blocked }: CounterProps) {
  const { p } = useApp()
  const task = delivery(bag, r)!
  const { w, listen, choices } = task
  const id = wordId(w)
  const audio = useAudio()
  const playing = audio === id
  const [input, change] = useState('')
  const [message, warn] = useState('')
  const feedback = useRef<HTMLDivElement>(null)
  const mustHear = listen || needsAudio(w)
  const disabled = blocked || (!r.heard && mustHear && !r.helped)
  const [heardHelp, allow] = useState(false)
  const current = r.results.length
  const n = r.ids.length
  const first = r.results.find((t) => t.id === id)
  const wrong = r.last && !r.solved
  const label = listen ? '听词投递' : mustHear ? '听写假名' : '写读音'
  const rack = useActionView(
    listen && !r.solved && !wrong && (r.helped ? 'help' : r.heard ? 'heard' : ''),
  )
  const latest = useRef(send)
  latest.current = send
  useEffect(() => {
    if (!wrong && !r.solved) return
    const frame = requestAnimationFrame(() => {
      const el = feedback.current
      if (el) el.scrollIntoView({ block: r.solved ? 'start' : 'nearest', behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [wrong, r.solved, r.last])
  async function speak() {
    if (playing) {
      stop()
      return
    }
    warn('')
    if (!mustHear && !r.heard) {
      if (!(await send({ type: 'heard' }))) return
      allow(true)
    } else if (r.heard && mustHear && !r.repeated) {
      if (!(await send({ type: 'repeat' }))) return
    }
    void play(id, {
      speed: p.speed,
      end: () => {
        if (!r.heard && mustHear) void latest.current({ type: 'heard' })
      },
      failed: (m) => warn(m),
    })
  }
  function write() {
    const kana = reading(input)
    if (!/^[ぁ-ゖー]{1,24}$/.test(kana)) {
      warn('请用假名填写。也可以先把罗马音转为平假名。')
      return
    }
    if (kana === r.last) {
      warn('这和上次一样，看看小字和长音。')
      return
    }
    warn('')
    stop()
    void send({ type: 'write', value: kana })
  }
  const pass = current + 1 === 2 * n
  return (
    <section className="office-paper stack">
      <div className="office-mini">
        <span>
          第 {current < n ? '一' : '二'} 趟 · {label}
        </span>
        <span>
          {(current % n) + 1} / {n}
        </span>
      </div>
      <div className="delivery-track">
        {r.ids.map((v, i) => (
          <i key={v} className={cx(i < current % n && 'done', i === current % n && 'active')} />
        ))}
      </div>
      {r.solved ? (
        <div ref={feedback} className="office-success stack" role="status">
          <h2>
            <Check size={19} />
            {r.misses ? '已订正' : listen ? '信送到了' : '读音写对了'}
          </h2>
          <WordDetails w={w} />
          <button
            className="btn primary"
            disabled={blocked}
            onClick={() => {
              stop()
              void send({ type: 'next' })
            }}
          >
            {pass ? '发车' : current + 1 === n ? (listen ? '换你写读音' : '去听词投递') : '下一封'}{' '}
            <ArrowRight />
          </button>
          {r.misses > 0 && <small>上次的错误也保留着。隔天回投时，再独立试一次。</small>}
        </div>
      ) : (
        <>
          {listen ? (
            <h2>这封信该投进哪一格？</h2>
          ) : mustHear ? (
            <h2>听到的词，怎么写？</h2>
          ) : (
            <>
              <h2>写出这个词的读音</h2>
              <div className="address-note">
                <strong lang="ja">{w.term}</strong>
                <p>{w.zh}</p>
              </div>
            </>
          )}
          <div className="office-tools">
            <button className="btn primary" disabled={blocked} onClick={() => void speak()}>
              {playing ? <Square /> : <Volume2 />}
              {playing ? '停止' : r.heard || heardHelp ? '再听一遍' : mustHear ? '听词音' : '听提示'}
            </button>
            <button
              className="link"
              disabled={blocked || r.helped}
              onClick={() => void send({ type: 'help' })}
            >
              <Eye size={17} />
              {r.helped ? '已看提示' : '看假名'}
            </button>
          </div>
          {(r.helped || wrong) && (
            <div className="office-clue" lang="ja">
              {w.reading}
            </div>
          )}
          {message && (
            <span className="warning" role="status">
              {message}
            </span>
          )}
          {listen ? (
            <div ref={rack} className="office-rack" role="group" aria-label="投递口">
              <Picture image="office-counter" alt="" className="post-counter" />
              {choices.map((candidate, i) => (
                <button
                  key={wordId(candidate)}
                  aria-label={colors[i] + ' · ' + candidate.term}
                  disabled={disabled || wordId(candidate) === r.last}
                  className={cx(wordId(candidate) === r.last && 'missed')}
                  onClick={() => {
                    stop()
                    void send({ type: 'pick', value: wordId(candidate) })
                  }}
                >
                  <span lang="ja">{candidate.term}</span>
                </button>
              ))}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                write()
              }}
            >
              <div className="parcel-form">
                <input
                  lang="ja"
                  aria-label="填写假名"
                  value={input}
                  onChange={(e) => {
                    change(e.target.value)
                    warn('')
                  }}
                  maxLength={32}
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  placeholder="输入假名或罗马音"
                />
                <button className="btn primary" disabled={disabled || !input.trim()}>
                  核对
                </button>
              </div>
              <KanaPad
                value={input}
                change={(s) => {
                  change(s)
                  warn('')
                }}
                disabled={blocked}
              />
            </form>
          )}
          {wrong ? (
            <div ref={feedback} className="feedback warn" role="status">
              {listen
                ? '「' +
                  r.last!.split('・')[0] +
                  '」的读音是「' +
                  r.last!.split('・')[1] +
                  '」。把信拿回来，再投一次。'
                : '刚才写了「' + r.last + '」。对照「' + w.reading + '」再写一次。'}
            </div>
          ) : (
            <small>
              {r.repeated
                ? '重听记作辅助，下次还能再试。'
                : disabled && mustHear
                  ? '听完就能作答。安静时可以看假名。'
                  : !mustHear
                    ? '听提示或看假名都会记为用过帮助。'
                    : first
                      ? '换个方向，再认一次。'
                      : '点投递口或下面的词签。'}
            </small>
          )}
        </>
      )}
    </section>
  )
}
function WordDetails({ w }: { w: MailWord }) {
  const { p, open } = useApp()
  const full = w.example.length > 110
  return (
    <>
      <div className="row split">
        <button className="office-word" onClick={() => open('词典', w.term, w.example, w.day)}>
          <Pronounced term={w.term} reading={w.reading} />
        </button>
        <AudioButton icon text={wordId(w)} label="重听词音" speed={p.speed} />
      </div>
      <p>{w.zh}</p>
      <details open={full ? undefined : true} className="office-example">
        <summary>
          <BookOpen size={16} /> {full ? '读原文' : '例句'}
        </summary>
        <p lang="ja">{w.example}</p>
        <AudioButton text={w.example} label={full ? '听原文' : '听例句'} speed={p.speed} />
      </details>
    </>
  )
}
function Receipt({
  r,
  state,
  bag,
  send,
  blocked,
  now,
  animate,
}: CounterProps & { state: Office; now: number; animate: boolean }) {
  const { p } = useApp()
  const { due, unused } = options(bag, state.ledger, now, p)
  const misses = new Set(r.results.filter((v) => v.misses || v.helped).map((v) => v.id))
  const waiting = [...misses].filter((id) => !p.cards['word:' + id]).length
  const words = r.ids.map((id) => bag.words.find((w) => wordId(w) === id)!)
  return (
    <section className="office-paper stack">
      <Flipbook
        sheet="office-departure"
        still="office-carriage"
        cols={4}
        rows={4}
        className="parcel-train"
        alt="包裹已装入红色邮车"
        play={animate}
      />
      <h2>{r.ids.length} 封信已上车</h2>
      <p>{r.ids.length - misses.size} 个词没看提示、两趟都一次答对。回投会先考读音。</p>
      <ul className="post-list">
        {words.map((w) => (
          <li key={wordId(w)}>
            <span lang="ja">
              {w.term}　{w.reading}
            </span>
            <small>{misses.has(wordId(w)) ? '再练' : <Check size={15} />}</small>
            <AudioButton text={wordId(w)} icon label={'听' + w.term} speed={p.speed} />
          </li>
        ))}
      </ul>
      {misses.size > 0 && (
        <button
          className="btn secondary"
          disabled={blocked || !waiting}
          onClick={() => void send({ type: 'queue' })}
        >
          <History />
          {waiting ? '把这 ' + waiting + ' 个易错词加入复习' : '易错词已在复习队列'}
        </button>
      )}
      {(due.length > 0 || unused.length > 0) && (
        <button
          className="btn primary"
          disabled={blocked}
          onClick={() =>
            void send({ type: 'begin', mode: due.length ? 'return' : 'new', seed: newSeed() })
          }
        >
          {due.length ? '回投旧词' : '再寄一组'} <ArrowRight />
        </button>
      )}
      <button className="link" disabled={blocked} onClick={() => void send({ type: 'close' })}>
        <PackageOpen />
        回到本课词袋
      </button>
    </section>
  )
}
