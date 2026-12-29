import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Lightbulb,
  Mail,
  MailOpen,
  BookmarkPlus,
} from 'lucide-react'
import { useApp } from '../lib/app'
import { shuffle } from '../lib/exam'
import { recordPilotTransfer, useClock } from './journal'
import { applyTransfer, transferPlan, type TransferAction } from './transfer'
import { keepReply, replyCue } from './reply'

type Row = ReturnType<typeof transferPlan>['inbox'][number]
const two = (day: number) => String(day).padStart(2, '0')
function useSlips() {
  const { p } = useApp()
  const now = useClock()
  return { now, ...transferPlan(p, now) }
}

export function TransferLink() {
  const { go } = useApp()
  const { pending } = useSlips()
  if (!pending.length) return null
  return (
    <button className="slip-link" type="button" onClick={() => go('transfer')}>
      <Mail />
      <span>
        <strong>七天后的小纸条</strong>
        <small>换个地方试一句 · 还有 {pending.length} 张</small>
      </span>
      <ChevronRight />
    </button>
  )
}

function Note({ item, next, turn }: { item: Row; next?: Row; turn: (row: Row) => void }) {
  const { p, confirm, go, locked } = useApp()
  const [choice, select] = useState<number>()
  const [busy, setBusy] = useState(false)
  const [failure, fail] = useState(false)
  const working = useRef(false)
  const feedback = useRef<HTMLDivElement>(null)
  const { slip, row } = item
  const { day, key } = slip
  const first = row?.first
  const hit = first?.pick === key
  const reply = replyCue(day)
  const kept = !!p.cards[reply.id]
  async function keep() {
    if (!first || kept || working.current || locked) return
    working.current = true
    setBusy(true)
    fail(false)
    try {
      let saved = false
      const ok = await confirm((draft) => {
        if (draft.created === p.created) saved = keepReply(draft, day, first.at)
      })
      if (!saved || !ok) fail(true)
    } finally {
      working.current = false
      setBusy(false)
    }
  }
  const order = shuffle(slip.choices.length, (p.created + day * 103) >>> 0)
  async function write(action: TransferAction) {
    if (working.current || locked) return
    working.current = true
    setBusy(true)
    fail(false)
    let entered = false
    let shown = 0
    let assisted = false
    try {
      const ok = await confirm((draft) => {
        if (draft.created !== p.created) return
        entered = applyTransfer(draft, day, action)
        // Read assistance inside the same lock as the first attempt.
        const result = entered && action.type === 'submit' ? draft.transfer?.[day] : undefined
        shown = result?.shown ?? 0
        assisted = !!result?.hint
      })
      if (!ok) fail(true)
      if (ok && entered && action.type === 'submit')
        recordPilotTransfer(String(day), action.pick === key, assisted, shown)
    } finally {
      setBusy(false)
      working.current = false
    }
  }
  useEffect(() => {
    if (!first) return
    feedback.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [first])
  return (
    <section className="slip-paper">
      <div className="slip-from">
        <span>
          {row ? <MailOpen /> : <Mail />} 第 {two(day)} 站
        </span>
        <span>{first ? '已读' : '新口信'}</span>
      </div>
      <h2>{slip.setting}</h2>
      {!row ? (
        <>
          <p>这张纸条只记第一次的选择。先试着自己读，卡住时可以拆开提示。</p>
          <button
            type="button"
            className="btn primary"
            disabled={busy || locked}
            onClick={() => void write({ type: 'open' })}
          >
            打开纸条 <ArrowRight />
          </button>
        </>
      ) : (
        <>
          <blockquote lang="ja">{slip.note}</blockquote>
          <p>{slip.ask}</p>
          <div className="slip-picks" role="group" aria-label="给纸条的答复">
            {order.map((i, n) => {
              const selected = (first?.pick ?? choice) === i
              return (
                <button
                  type="button"
                  key={i}
                  aria-pressed={selected}
                  disabled={!!first || busy || locked}
                  onClick={() => select(i)}
                >
                  <span>{String.fromCharCode(65 + n)}</span>
                  <span lang={slip.japanese ? 'ja' : 'zh-CN'}>{slip.choices[i]}</span>
                  {selected && <Check aria-label={first ? '首答' : '已选'} />}
                </button>
              )
            })}
          </div>
          {first ? (
            <div className="slip-result" ref={feedback} role="status">
              <b>
                {row.hint ? '用过提示' : '未用提示'} · {hit ? '第一次就对了' : '换个角度再看'}
              </b>
              <p>
                正确答复　<span lang={slip.japanese ? 'ja' : 'zh-CN'}>{slip.choices[key]}</span>
              </p>
              <p>{slip.why}</p>
              <div className="slip-again">
                <small>换你来说</small>
                <p>{reply.front}</p>
                <button
                  type="button"
                  className="link"
                  disabled={kept || busy || locked}
                  onClick={() => void keep()}
                >
                  {kept ? <Check /> : <BookmarkPlus />}
                  {kept ? '这句已加入复习' : '把这句加入复习'}
                </button>
              </div>
              {next ? (
                <button type="button" className="btn primary" onClick={() => turn(next)}>
                  下一张纸条 <ArrowRight />
                </button>
              ) : (
                <button type="button" className="btn primary" onClick={() => go('today')}>
                  回到今天 <ArrowRight />
                </button>
              )}
            </div>
          ) : (
            <>
              {row.hint ? (
                <p role="status" className="slip-hint">
                  {slip.clue}
                </p>
              ) : (
                <button
                  type="button"
                  className="link"
                  disabled={busy || locked}
                  onClick={() => void write({ type: 'hint' })}
                >
                  <Lightbulb />
                  拆开提示
                </button>
              )}
              <button
                type="button"
                className="btn primary"
                disabled={choice === undefined || busy || locked}
                onClick={() => choice !== undefined && void write({ type: 'submit', pick: choice })}
              >
                确认答复 <ArrowRight />
              </button>
            </>
          )}
        </>
      )}
      {failure && (
        <p className="warning" role="alert">
          暂时没能保存，检查本机存储后再试。
        </p>
      )}
    </section>
  )
}
export function TransferPage({ source }: { source?: number }) {
  const { go } = useApp()
  const { inbox, pending, done, next, now } = useSlips()
  const [current, set] = useState<number | undefined>(source)
  const anchor = useRef<HTMLHeadingElement>(null)
  const chosen = inbox.find((r) => r.open && r.slip.day === current) ?? pending[0]
  // Pin the open page. Completing a card removes it from pending, but the
  // result remains in place until the reader explicitly moves on.
  useEffect(() => {
    if (chosen && chosen.slip.day !== current) set(chosen.slip.day)
  }, [chosen?.slip.day, current])
  const turn = (item: Row) => {
    set(item.slip.day)
    anchor.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const waiting = Math.ceil((next - now) / 3600000)
  const readyIn = waiting > 24 ? '还要约 ' + Math.ceil(waiting / 24) + ' 天' : waiting + ' 小时内送到'
  return (
    <main className="slips narrow stack">
      <nav className="post-nav">
        <button onClick={() => go('today')}>
          <ArrowLeft />
          回到今天
        </button>
        <button onClick={() => go('journal')}>
          手帐 <ChevronRight />
        </button>
      </nav>
      <div>
        <h1 tabIndex={-1} ref={anchor}>
          七天后的小纸条
        </h1>
        <p>走完前两章的任一站，满七天会收到一张。可以看提示，首答单独记下。</p>
      </div>
      {chosen ? (
        <Note
          key={chosen.slip.day}
          item={chosen}
          next={pending.find((r) => r.slip.day !== chosen.slip.day)}
          turn={turn}
        />
      ) : (
        <section className="slip-paper">
          <h2>{done.length ? '纸条都读完了' : '等小晴捎来口信'}</h2>
          {Number.isFinite(next) ? (
            <p>下一张{readyIn}。</p>
          ) : done.length === 11 ? (
            <p>博多和云仙的十一张纸条都收齐了。</p>
          ) : (
            <button className="btn secondary" onClick={() => go('adventure/1')}>
              回到博多站 <ArrowRight />
            </button>
          )}
        </section>
      )}
      {done.length > 0 && (
        <section className="slip-book">
          <h2>读过的纸条 · {done.length} / 11</h2>
          {done.map((item) => {
            const { slip, row } = item
            return (
              <button
                key={slip.day}
                type="button"
                aria-current={slip.day === chosen?.slip.day ? 'step' : undefined}
                onClick={() => turn(item)}
              >
                <span>
                  {two(slip.day)}　{slip.setting}
                </span>
                <small>
                  {row?.hint ? '有提示' : row?.first?.pick === slip.key ? '独立答对' : '首答有误'}
                </small>
              </button>
            )
          })}
        </section>
      )}
    </main>
  )
}
