import { useRef, useState } from 'react'
import { ArrowRight, BedSingle, CookingPot, DoorOpen, RotateCcw } from 'lucide-react'
import { cx } from '../lib/app'
import { arrangement, entryValue, legalBoard, type Beat } from './boards'
import type { Action, Session } from './session'
import { useBoardResubmit } from '../encounter/resubmit'
import './morning.css'

const times: Record<string, number> = { 五点半: 330, 六点: 360, 六点半: 390, 七点: 420 }
const labels = [BedSingle, CookingPot, DoorOpen]

function Hands({ minutes }: { minutes?: number }) {
  const time = minutes ?? 360
  return (
    <svg viewBox="0 0 100 104" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
        <path d="M26 86l-5 11m52-11 5 11M44 8h12M50 8v8" />
        <path fill="var(--clock-glaze)" d="M13 31C1 17 21 1 34 11ZM87 31C99 17 79 1 66 11Z" />
        <circle cx="50" cy="54" r="41" fill="var(--clock-glaze)" />
        <circle cx="50" cy="54" r="35" strokeWidth="1.9" fill="#fffdf0" />
        {Array.from({ length: 12 }, (_, i) => (
          <path
            key={i}
            transform={'rotate(' + i * 30 + ' 50 54)'}
            strokeWidth={i % 3 === 0 ? 2.5 : 1.3}
            d={i % 3 === 0 ? 'M50 23v4' : 'M50 23v2'}
          />
        ))}
        {minutes !== undefined && (
          <>
            <path transform={'rotate(' + time / 2 + ' 50 54)'} d="M50 54V37" strokeWidth="5" />
            <path
              transform={'rotate(' + time * 6 + ' 50 54)'}
              d="M50 54V29"
              strokeWidth="3"
              stroke="#b43c23"
            />
            <circle cx="50" cy="54" r="3" fill="#f0b555" strokeWidth="2" />
          </>
        )}
      </g>
      {minutes === undefined && (
        <text x="50" y="64" fontSize="29" textAnchor="middle" fill="currentColor">
          ?
        </text>
      )}
    </svg>
  )
}

function Alarm({
  row,
  items,
  at,
  disabled,
  send,
}: {
  row: number
  items: string[]
  at: number
  disabled: boolean
  send: (action: Action) => void
}) {
  const [name, ...options] = items
  const order = options
    .map((label, i) => ({ value: times[label], label, i }))
    .sort((a, b) => a.value - b.value)
  const index = order.findIndex((v) => v.i === at)
  const drag = useRef<{ id: number; y: number; start: number } | undefined>(undefined)
  const [draft, show] = useState<number>()
  const current = order[draft ?? index]
  const Icon = labels[row]
  const limit = (v: number) => Math.max(0, Math.min(order.length - 1, v))
  const commit = (n: number) => {
    const target = order[limit(n)]
    if (!disabled && target.i !== at) send({ type: 'dial', row, value: target.i })
  }
  function cancel() {
    drag.current = undefined
    show(undefined)
  }
  const gesture = (y: number) => {
    const d = drag.current!
    const offset = Math.round((d.y - y) / 21)
    return d.start < 0 ? limit(1 + offset) : limit(d.start + offset)
  }
  return (
    <div className="dial-row little-alarm" role="group" aria-label={name}>
      <strong>
        <Icon aria-hidden="true" />
        {name}
      </strong>
      <div
        className="alarm-face"
        data-moving={draft !== undefined}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-label={name + '的闹钟'}
        aria-valuemin={0}
        aria-valuemax={order.length}
        aria-valuenow={current ? order.indexOf(current) + 1 : 0}
        aria-valuetext={current?.label ?? '还没定时'}
        aria-orientation="vertical"
        onKeyDown={(e) => {
          if (disabled) return
          const key = e.key
          if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return
          e.preventDefault()
          commit(
            key === 'Home'
              ? 0
              : key === 'End'
                ? order.length - 1
                : index + (['ArrowRight', 'ArrowUp'].includes(key) ? 1 : -1),
          )
        }}
        onPointerDown={(e) => {
          if (disabled || !e.isPrimary || e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { id: e.pointerId, y: e.clientY, start: index }
        }}
        onPointerMove={(e) => {
          if (!disabled && drag.current?.id === e.pointerId && Math.abs(e.clientY - drag.current.y) > 5)
            show(gesture(e.clientY))
        }}
        onPointerUp={(e) => {
          if (drag.current?.id !== e.pointerId) return
          if (Math.abs(e.clientY - drag.current.y) > 5) commit(gesture(e.clientY))
          cancel()
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      >
        <Hands minutes={current?.value} />
        <span>
          {current
            ? String(Math.floor(current.value / 60)).padStart(2, '0') +
              ':' +
              String(current.value % 60).padStart(2, '0')
            : '--:--'}
        </span>
      </div>
      <div className="alarm-numbers">
        {order.map(({ i, label }) => (
          <button
            type="button"
            key={label}
            disabled={disabled}
            aria-pressed={at === i}
            onClick={() => send({ type: 'dial', row, value: i })}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Morning({
  b,
  s,
  send: dispatch,
  disabled,
}: {
  b: Beat
  s: Session
  send: (a: Action) => void
  disabled: boolean
}) {
  const { allowed, dialog, send } = useBoardResubmit(6, s, b, dispatch)
  if (b.mode !== 'dial') return null
  const ink = arrangement(b, s.current.ink)
  const locked =
    disabled || !legalBoard(b, ink, true) || (!allowed && entryValue(b, ink) === s.current.last)
  return (
    <section className="mission-board board-dial bedside" aria-label="三个早晨的闹钟">
      <div className="board-caption">
        <span>上下拨钟，每格半小时。也可以点时间。</span>
        <button onClick={() => send({ type: 'reset' })} disabled={disabled || ink.every((v) => v === -1)}>
          <RotateCcw size={15} /> 重置
        </button>
      </div>
      <div className={cx('clock-shelf', disabled && 'waiting')}>
        {b.dials.map((items, i) => (
          <Alarm key={i} items={items} row={i} at={ink[i]} disabled={disabled} send={send} />
        ))}
      </div>
      <button
        className="btn primary board-submit"
        disabled={locked}
        onClick={() => send({ type: 'deliver' })}
      >
        把闹钟摆好 <ArrowRight size={18} />
      </button>
      {dialog}
    </section>
  )
}
