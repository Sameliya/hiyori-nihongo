import { dayLabel, stationNumber } from '../lib/course'
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Check, ChevronRight, Gift, MailOpen, Undo2 } from 'lucide-react'
import { type Actor, CastFace, cast } from '../cast/CastFace'
import { useApp } from '../lib/app'
import { shuffle } from '../lib/exam'
import { cached, catalog } from '../lib/resources'
import { AudioSequence } from '../ui/AudioSequence'
import { Japanese } from '../ui/Japanese'
import { Picture } from '../ui/Loading'
import { Modal } from '../ui/Modal'
import { moveGift, readBonds, remembered, seals, type GiftMove } from './engine'
import { companions, errands, type Bonds, type Gift as GiftState, type Journey } from './schema'
import { finalNotes, lineFor, memoryLabel, stories } from './stories'
import './bonds.css'

const useBook = () => {
  const { p } = useApp()
  return useMemo(() => readBonds(p, Date.now()), [p])
}
export function CompanionLine({ day }: { day: number }) {
  const line = lineFor(useBook(), day)
  if (!line) return null
  return (
    <aside className="bond-line" aria-label={cast[line.actor] + '记得的事'}>
      <CastFace actor={line.actor} mood="happy" size={42} />
      <p>
        <b>{cast[line.actor]}</b> {line.text}
      </p>
    </aside>
  )
}

function Present({ cell }: { cell: number }) {
  const path = catalog.art['counter-pieces']
  const [visible, set] = useState(navigator.onLine)
  useEffect(() => {
    if (!path || navigator.onLine) return
    let live = true
    void cached(path)
      .then((r) => {
        if (r && live) set(true)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [path])
  return (
    <span className="bond-piece" aria-hidden="true">
      {path && visible ? (
        <Picture
          image="counter-pieces"
          alt=""
          draggable={false}
          style={{ left: -100 * (cell % 6) + '%', top: -100 * Math.floor(cell / 6) + '%' }}
          onError={() => set(false)}
        />
      ) : (
        <Gift />
      )}
    </span>
  )
}

function Dialogue({ actor }: { actor: Actor }) {
  const { p } = useApp()
  const story = stories[actor]
  return (
    <div className="bond-tape">
      <AudioSequence lines={story.lines} rate={p.speed} label="重听对话" />
      <details className="bond-pages">
        <summary>查看对话原文</summary>
        {story.lines.map((line) => (
          <p key={line}>
            <Japanese text={line} day={story.source} interactive={false} />
          </p>
        ))}
      </details>
    </div>
  )
}

function Seal({
  actor,
  gift,
  busy,
  send,
}: {
  actor: Actor
  gift: GiftState
  busy: boolean
  send: (move: GiftMove) => void
}) {
  const story = stories[actor]
  const [order, put] = useState<string[]>([])
  const [retry, showHint] = useState(false)
  const pieces = [...seals[actor], story.extra]
  const ready = order.length === 2
  function choose(text: string) {
    showHint(false)
    put((old) => (old.includes(text) ? old.filter((x) => x !== text) : [...old, text]))
  }
  return (
    <div className="stack bond-seal">
      <Dialogue actor={actor} />
      <p>{story.cue}</p>
      <ol className="bond-slots" aria-live="polite">
        {story.slots.map((label, i) => (
          <li key={label}>
            <small>{label}</small>
            {order[i] ? (
              <button disabled={busy} onClick={() => choose(order[i])} aria-label={'取回' + order[i]}>
                <span lang="ja">{order[i]}</span> <Undo2 size={14} aria-hidden="true" />
              </button>
            ) : (
              <span>{i === order.length ? '放在这里' : '　'}</span>
            )}
          </li>
        ))}
      </ol>
      <div className="bond-tiles" role="group" aria-label="选两张纸条">
        {shuffle(pieces.length, gift.earned).map((i) => {
          const text = pieces[i],
            picked = order.includes(text)
          return (
            <button
              className="btn secondary"
              key={text}
              disabled={busy || (!picked && ready)}
              lang="ja"
              aria-label={text}
              aria-pressed={picked}
              onClick={() => choose(text)}
            >
              <Japanese text={text} day={story.source} interactive={false} />
            </button>
          )
        })}
      </div>
      {retry && (
        <p role="status" className="warning">
          {story.hint}
        </p>
      )}
      <button
        className="btn primary"
        disabled={busy || !ready || retry}
        onClick={() => {
          if (order.some((word, i) => word !== seals[actor][i])) {
            showHint(true)
            return
          }
          send({ kind: 'open', order })
        }}
      >
        拆开回礼 <MailOpen size={18} />
      </button>
    </div>
  )
}
function Parcel({ actor, entry, gift }: { actor: Actor; entry: Journey; gift: GiftState }) {
  const { locked, confirm } = useApp()
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState(false)
  const story = stories[actor]
  const [origin, follow] = errands[actor]
  const first = remembered(entry, origin)!,
    second = remembered(entry, follow)!
  const present = story.gifts[first]
  async function send(move: GiftMove) {
    if (busy || locked) return
    setBusy(true)
    fail(false)
    try {
      let changed = false
      const saved = await confirm((draft) => {
        changed = moveGift(draft, actor, move, Date.now())
      })
      fail(!saved || !changed)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {gift.opened === undefined ? (
        <>
          <p>
            {story.recollection[first]}
            {story.followUp[second]}
          </p>
          <Seal actor={actor} gift={gift} busy={busy || locked} send={(move) => void send(move)} />
        </>
      ) : (
        <>
          <div className="bond-unwrapped row" role="status">
            <Present cell={present.cell} />
            <div>
              <small className="muted">来自{cast[actor]}</small>
              <h3>{present.name}</h3>
            </div>
          </div>
          {gift.reply === undefined ? (
            <>
              <p>{story.question}</p>
              {story.actions.map((label, i) => (
                <button
                  key={label}
                  type="button"
                  className="btn secondary"
                  disabled={busy || locked}
                  onClick={() => void send({ kind: 'reply', side: i === 0 ? 0 : 1 })}
                >
                  {label}
                </button>
              ))}
            </>
          ) : (
            <>
              <div className="bond-outcome" role="status">
                <span className="row good">
                  <Check size={16} />
                  {story.actions[gift.reply]}
                </span>
                <p>{story.outcomes[gift.reply]}</p>
              </div>
              <Dialogue actor={actor} />
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="warning">
          本页进度未能更新，请重新打开。
        </p>
      )}
    </>
  )
}

function CompanionPage({ actor, entry, close }: { actor: Actor; entry?: Journey; close: () => void }) {
  const { go } = useApp()
  const missing = errands[actor].filter((d) => remembered(entry, d) === undefined)
  const title = cast[actor] + (entry?.gift ? '的回礼' : '的手记')
  return (
    <Modal title={title} onClose={close} small>
      <div className="stack bond-page">
        {entry?.gift ? (
          <Parcel actor={actor} entry={entry} gift={entry.gift} />
        ) : (
          <>
            <div className="row">
              <CastFace actor={actor} mood="normal" size={65} />
              <p>
                和{cast[actor]}走完第 {errands[actor].map(stationNumber).join('、')}{' '}
                站，就能拆开一份回礼。
              </p>
            </div>
            {missing.map((day) => (
              <button
                key={day}
                className="btn secondary"
                onClick={() => {
                  close()
                  go('adventure/' + day)
                }}
              >
                去{dayLabel(day)} <ArrowRight />
              </button>
            ))}
          </>
        )}
        {entry && (
          <details className="bond-pages" open={!entry.gift || entry.gift.reply !== undefined}>
            <summary>一起走过的路</summary>
            <ol>
              {entry.memories.map((m) => (
                <li key={m.day}>
                  <small className="muted">{dayLabel(m.day)}</small>
                  <span>{memoryLabel(m)}</span>
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </Modal>
  )
}

function Farewell({ book }: { book?: Bonds }) {
  const notes = finalNotes(book)
  return notes.length ? (
    <details className="bond-pages bond-farewell">
      <summary>旅伴的封底留言</summary>
      {notes.map(({ actor, text }) => (
        <div className="bond-line" key={actor}>
          <CastFace actor={actor} size={42} mood="happy" />
          <p>
            <b>{cast[actor]}</b> {text}
          </p>
        </div>
      ))}
    </details>
  ) : null
}
export function CompanionGift({ day }: { day: number }) {
  const book = useBook()
  const [open, setOpen] = useState(false)
  if (day === 100) return <Farewell book={book} />
  const actor = companions.find((a) => book?.[a]?.gift?.station === day)
  if (!actor) return null
  const entry = book![actor]!
  const title = (entry.gift?.opened === undefined ? '打开' : '查看') + cast[actor] + '的回礼'
  return (
    <>
      <button className="bond-invitation row" onClick={() => setOpen(true)}>
        <CastFace actor={actor} mood="happy" size={48} />
        <span>{title}</span>
        <ChevronRight size={18} />
      </button>
      {open && <CompanionPage actor={actor} entry={entry} close={() => setOpen(false)} />}
    </>
  )
}
export function BondsBook() {
  const book = useBook()
  const [actor, set] = useState<Actor>()
  return (
    <section className="bond-book" aria-label="旅伴的回礼">
      <h2>旅伴的回礼</h2>
      <div className="bond-faces">
        {companions.map((a) => {
          const entry = book?.[a],
            gift = entry?.gift
          const status = gift
            ? gift.opened === undefined
              ? '待拆开'
              : gift.reply === undefined
                ? '待回复'
                : '已收下'
            : entry
              ? '有手记'
              : '去见面'
          return (
            <button
              key={a}
              className="bond-face"
              data-actor={a}
              aria-label={cast[a] + '，' + status + '，查看旅伴手记'}
              onClick={() => set(a)}
            >
              <CastFace actor={a} mood={gift ? 'happy' : 'normal'} size={54} />
              <b>{cast[a]}</b>
              <small className={gift && gift.reply === undefined ? 'warning' : 'muted'}>{status}</small>
            </button>
          )
        })}
      </div>
      <Farewell book={book} />
      {actor && <CompanionPage actor={actor} entry={book?.[actor]} close={() => set(undefined)} />}
    </section>
  )
}
