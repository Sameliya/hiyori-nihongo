import { useEffect, useRef, useState, type PointerEvent as Touch } from 'react'
import { Check, GripVertical, Paperclip, BookOpen, Mail, Eye } from 'lucide-react'
import { useApp } from '../lib/app'
import type { Course } from '../lib/course'
import type { Session, Task } from '../adventure/session'
import type { Stop } from '../adventure/route'
import {
  paperMove,
  receivedFrom,
  sceneEvidence,
  senderOf,
  type Evidence,
  type PaperAction,
} from './engine'
import { readingAid } from './clues'
import { firstReminder } from './reminders'
import './encounter.css'
export { allowsEncounter, assistedEncounter, encounterFor } from './engine'

type Props = { card: Evidence; apply: (action: PaperAction) => Promise<boolean> }
function Desk({ card, apply }: Props) {
  const { locked } = useApp()
  const [busy, pending] = useState(false)
  const [error, inform] = useState(false)
  const [hintOpen, toggleHint] = useState(!!card.slip?.hint)
  const drawing = useRef<{
    pointer: number
    index: number
    x: number
    y: number
    moving: boolean
  } | null>(null)
  const skipTap = useRef(false)
  const title = useRef<HTMLHeadingElement>(null)
  const clip = useRef<HTMLButtonElement>(null)
  const slip = card.slip
  const retry = slip?.picked !== undefined && slip.last === slip.picked && slip.picked !== card.right
  const label = card.sender === 'tanaka' ? '拿取信牌' : card.sender === 'rin' ? '取画册' : '夹回手帐'

  // Keep the original feedback and the first strip in view together. On short
  // phones the rest can scroll naturally; the fixed bars never cover the start.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const sheet = title.current
      if (!sheet || sheet.closest('.encounter-proof')?.contains(document.activeElement)) return
      sheet.focus({ preventScroll: true })
      const box = sheet.closest('.scene-outcome') ?? sheet
      box.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  async function send(action: PaperAction) {
    if (locked || busy) return
    pending(true)
    try {
      inform(!(await apply(action)))
    } finally {
      pending(false)
    }
  }
  function start(e: Touch<HTMLButtonElement>, index: number) {
    skipTap.current = false
    if (!e.isPrimary || e.button !== 0 || !(e.target as Element).closest('.proof-grip')) return
    drawing.current = { pointer: e.pointerId, index, x: e.clientX, y: e.clientY, moving: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function over(x: number, y: number) {
    const rect = clip.current?.getBoundingClientRect()
    return !!rect && rect.left <= x && x <= rect.right && rect.top <= y && y <= rect.bottom
  }
  function drag(e: Touch<HTMLButtonElement>) {
    const d = drawing.current
    if (!d || d.pointer !== e.pointerId) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (!d.moving && Math.hypot(dx, dy) < 7) return
    d.moving = true
    e.currentTarget.style.transform = 'translateY(' + dy + 'px)'
    e.currentTarget.classList.add('lifting')
    clip.current?.classList.toggle('receiving', over(e.clientX, e.clientY))
  }
  function stop(e: Touch<HTMLButtonElement>) {
    const d = drawing.current
    if (!d || d.pointer !== e.pointerId) return
    drawing.current = null
    e.currentTarget.style.removeProperty('transform')
    e.currentTarget.classList.remove('lifting')
    clip.current?.classList.remove('receiving')
    if (!d.moving) return
    skipTap.current = true
    if (e.type === 'pointerup' && over(e.clientX, e.clientY)) void send({ type: 'place', index: d.index })
  }
  return (
    <section className="encounter-proof" aria-label={card.object} aria-busy={busy}>
      <div className="proof-caption">
        <h3 ref={title} tabIndex={-1}>
          {card.object}
        </h3>
        <button
          className="proof-hint"
          disabled={busy || (locked && !slip?.hint)}
          aria-expanded={hintOpen && !!slip?.hint}
          onClick={() => {
            if (slip?.hint) toggleHint(!hintOpen)
            else {
              toggleHint(true)
              void send({ type: 'hint' })
            }
          }}
        >
          <Eye size={15} />
          {hintOpen && slip?.hint ? '收起说明' : '看说明'}
        </button>
      </div>
      <p className="proof-ask">{card.ask}</p>
      {hintOpen && slip?.hint && <p className="proof-guide">{readingAid(card.slot, card.sender)}</p>}
      <div className="proof-bank" role="group" aria-label="挑一张纸条">
        {card.fragments.map(([line], i) => (
          <button
            className="proof-fragment"
            key={i}
            disabled={busy || locked}
            aria-pressed={slip?.picked === i}
            onPointerDown={(e) => start(e, i)}
            onPointerMove={drag}
            onPointerUp={stop}
            onPointerCancel={stop}
            onLostPointerCapture={stop}
            onClick={(e) => {
              if (skipTap.current && e.detail > 0) {
                skipTap.current = false
                return
              }
              void send({ type: 'select', index: i })
            }}
          >
            <span className="proof-grip" aria-hidden="true">
              <GripVertical size={18} />
            </span>
            <span lang="ja" className="proof-words">
              {line}
            </span>
            {slip?.picked === i && <Check size={17} aria-hidden="true" />}
          </button>
        ))}
      </div>
      <div className="proof-status" role="status" aria-live="polite">
        {error
          ? '纸条没夹好，请再核对一次。'
          : retry && slip?.picked != null
            ? card.fragments[slip.picked][1]
            : null}
      </div>
      <button
        ref={clip}
        className="proof-attach"
        disabled={busy || locked || slip?.picked == null || retry}
        onClick={() => void send({ type: 'attach' })}
      >
        <Paperclip size={18} />
        {retry ? '换一张再试' : slip?.picked == null ? '点选纸条，或拖左侧把手到这里' : label}
      </button>
    </section>
  )
}

function Collected({ card }: { card: Evidence }) {
  const badge = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const controls = badge.current
        ?.closest('.scene-step')
        ?.querySelector<HTMLElement>('.scene-controls')
      // The user may have selected a different control between hydration
      // and this frame. Never redirect their next Enter to the first choice.
      if (!controls || controls.contains(document.activeElement)) return
      if (document.activeElement?.matches('button:enabled, a[href],input,select,textarea')) return
      const enabled = controls.querySelector<HTMLButtonElement>('button:not(:disabled)')
      enabled?.focus({ preventScroll: true })
      controls.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  const [line, meaning] = card.fragments[card.right]
  return (
    <div ref={badge} className="encounter-saved" role="status">
      <div>
        <Paperclip size={16} />
        <span lang="ja">{line}</span>
      </div>
      <p>{meaning}</p>
    </div>
  )
}

export function useEncounter(
  station: Stop,
  course: Course,
  s: Session,
  raw: string | undefined,
  task: Task | undefined,
) {
  const { p, confirm } = useApp()
  const reminder = firstReminder(station.day, s)
  const card = sceneEvidence(p, station, course, s, task)
  const complete = !!card?.slip?.found && card.slip.last === card.right
  const blocked = !!card && !complete
  const panel = card ? (
    complete ? (
      <Collected key={card.key} card={card} />
    ) : (
      <Desk
        key={card.key}
        card={card}
        apply={async (action) => {
          let moved = false
          const saved = await confirm((draft) => {
            moved = paperMove(draft, station, course, raw, card, action)
          })
          return saved && moved
        }}
      />
    )
  ) : null
  return {
    blocked,
    panel,
    actor: card?.actor ?? reminder?.[0],
    reminder: reminder?.[1],
    repaired: complete && !card?.sender,
  }
}

export function ForwardNote({ day, session }: { day: number; session: Session }) {
  const { p } = useApp()
  if (![1, 9, 10, 11].includes(day)) return null
  const booked = day === 1 ? senderOf(session) : undefined
  const received = receivedFrom(p)
  let text = ''
  if (booked) {
    if (received) return null
    text =
      booked === 'rin'
        ? '林指着报名卡上的「留学生」。“我寄了本画册去云仙，封面就写了这三个字。到时帮我认一认吧。”'
        : '田中在报名卡背面写下「田中より」。“以后见到这几个字，就知道是我寄的了。”'
  } else if (day === 9 && received) {
    text =
      received === 'rin'
        ? '千代把你从柜台认出的画册放在林的枕边，画笔也削好了。'
        : '千代把你挑的取信牌挂在钥匙旁。“明天有信到，我就把牌子翻过来。”'
  } else if (day === 10 && received === 'rin') {
    text = '林摊开你在柜台领回的画册。昨天随手勾的两道浪，今天刚好接上了画框里的海。'
  } else if (day === 11 && received === 'tanaka') {
    text = '取信牌翻了个面。千代递来的信袋里还藏着一张小画。桥是田中画的，桥下趴着小晴。'
  }
  if (!text) return null
  const Icon = (booked ?? received) === 'rin' ? BookOpen : Mail
  return (
    <aside className="encounter-forward">
      <Icon size={19} aria-hidden="true" />
      <p>{text}</p>
    </aside>
  )
}
