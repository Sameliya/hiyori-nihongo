import { useRef, useState, type PointerEvent } from 'react'
import { Aperture, ChevronDown, ChevronUp, Scissors, Undo2 } from 'lucide-react'
import { cx } from '../lib/app'
import { type Round } from './types'
import { type Send, describe, inFrame, initial, lowerBead, routeStep } from './engine'

type Props = {
  backdrop?: React.ReactNode
  q: Round
  slots: number[]
  send: Send
  disabled: boolean
  version: number
}
type Mode = 'walk' | 'frame' | 'head' | 'tail' | 'lower' | 'upper'
type Gesture = {
  pointer: number
  mode: Mode
  col: number
  version: number
  x: number
  y: number
  moved: boolean
  value: number[]
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const corner = (i: number) => ['左上', '右上', '', '左下', '右下'][i]
const names = { walk: '画路线', frame: '移取景框', trim: '剪纸带', beads: '拨算盘' }
const tips = {
  walk: '画线或逐格点。只走上下左右，点走过的格退回。',
  frame: '把方框拖到需要的角，或点一下那个角。',
  trim: '左边定开头，右边定结尾。两端都保留。',
  beads: '上珠值 5，下珠每颗值 1。点下珠可一次拨几颗。零也要选。',
}
const trim = (v: number[], side: 'head' | 'tail', i: number) =>
  side === 'head' ? [i, Math.max(i, v[1])] : [Math.min(i, v[0]), i]
function setAt(v: number[], col: number, value: number) {
  return v.map((n, i) => (i === col ? value : n))
}
const labelLang = (word: string) => (/[あ-んア-ン]/.test(word) ? 'ja' : undefined)

export function Bench({ q, slots, send, disabled, version, backdrop }: Props) {
  const surface = useRef<HTMLDivElement>(null)
  const grip = useRef<Gesture | null>(null)
  const recent = useRef(0)
  const [preview, show] = useState<number[]>()
  const [tip, remind] = useState('')
  const now = preview ?? slots
  const put = (value: number[], expected = version) => {
    if (disabled || expected !== version || value.join() === slots.join()) return
    remind('')
    void send({ kind: 'arrange', slots: value }, expected)
  }
  function change(index: number, mode: Mode, col: number, value: number[], dragging = false) {
    if (mode === 'walk') return q.labels[index] === '墙' ? value : routeStep(value, index)
    if (mode === 'frame') return [index]
    if (mode === 'head' || mode === 'tail') return trim(value, mode, index)
    const prior = slots[col],
      upper = prior >= 5
    if (mode === 'upper') return setAt(slots, col, Math.max(0, prior) + (upper ? -5 : 5))
    return setAt(slots, col, dragging ? (upper ? 5 : 0) + index : lowerBead(prior, index))
  }
  function target(x: number, y: number, mode: Mode, col: number) {
    const surfaceEl = surface.current
    if (!surfaceEl) return
    const b = surfaceEl.getBoundingClientRect()
    if (x < b.left || x > b.right || y < b.top || y > b.bottom) return
    if (mode === 'walk' || mode === 'frame') {
      const rx = (x - b.left) / b.width,
        ry = (y - b.top) / b.height
      if (mode === 'frame') return (rx >= 0.5 ? 1 : 0) + (ry >= 0.5 ? 3 : 0)
      return clamp(Math.floor(ry * 3), 0, 2) * 3 + clamp(Math.floor(rx * 3), 0, 2)
    }
    const cell = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-place]')
    if (!cell || !surfaceEl.contains(cell)) return
    const n = Number(cell.dataset.place)
    if (mode === 'head' || mode === 'tail') return n
    if (mode === 'lower' && Number(cell.dataset.col) === col && n > 0) return n
    if (mode === 'upper' && Number(cell.dataset.col) === col && n === 0) return 0
  }
  function handlers(index: number, mode: Mode, col = 0) {
    const end = (ev: PointerEvent<HTMLButtonElement>, abort = false) => {
      const g = grip.current
      if (!g || g.pointer !== ev.pointerId) return
      grip.current = null
      show(undefined)
      if (!g.moved && !abort && g.version === version) return
      recent.current = performance.now() + 400
      if (abort || disabled || g.version !== version) return
      const dest = target(ev.clientX, ev.clientY, g.mode, g.col)
      if (dest !== undefined) put(change(dest, mode, col, g.value, true), g.version)
    }
    return {
      onPointerDown: (ev: PointerEvent<HTMLButtonElement>) => {
        if (disabled || !ev.isPrimary || ev.button !== 0 || grip.current) return
        recent.current = 0
        ev.currentTarget.setPointerCapture(ev.pointerId)
        grip.current = {
          version,
          mode,
          col,
          pointer: ev.pointerId,
          x: ev.clientX,
          y: ev.clientY,
          moved: false,
          value: change(index, mode, col, slots),
        }
      },
      onPointerMove: (ev: PointerEvent<HTMLButtonElement>) => {
        const g = grip.current
        if (!g || g.pointer !== ev.pointerId || g.version !== version) return
        if (!g.moved && Math.hypot(g.x - ev.clientX, g.y - ev.clientY) < 7) return
        g.moved = true
        const dest = target(ev.clientX, ev.clientY, g.mode, g.col)
        if (dest === undefined) return
        g.value = change(dest, g.mode, g.col, g.value, true)
        show(g.value)
      },
      onPointerUp: (e: PointerEvent<HTMLButtonElement>) => end(e),
      onPointerCancel: (e: PointerEvent<HTMLButtonElement>) => end(e, true),
      onLostPointerCapture: (e: PointerEvent<HTMLButtonElement>) => end(e, true),
      onClick: () => {
        if (performance.now() < recent.current) {
          recent.current = 0
          return
        }
        const next = change(index, mode, col, slots)
        if (mode === 'walk' && next === slots) remind('从脚印停下的地方往旁边走一格，不能斜着跳。')
        else put(next)
      },
    }
  }
  return (
    <section className={'region-work region-' + q.kind} aria-label={names[q.kind]}>
      <header>
        <b>{names[q.kind]}</b>
        <button
          type="button"
          onClick={() => {
            remind('')
            put(initial(q))
          }}
          disabled={disabled || slots.join() === initial(q).join()}
        >
          <Undo2 />
          重置
        </button>
      </header>
      <p className="region-tip" aria-live="polite">
        {tip || tips[q.kind]}
      </p>
      <div className="region-surface" ref={surface}>
        {q.kind === 'walk' && (
          <>
            <svg
              viewBox="0 0 300 300"
              preserveAspectRatio="none"
              className="region-lines"
              aria-hidden="true"
            >
              <path d="M50 23H250 M50 123H250 M50 223H250 M50 23V223 M150 23V223 M250 23V223" />
              <polyline
                points={now
                  .map((i) => 50 + (i % 3) * 100 + ',' + (23 + Math.floor(i / 3) * 100))
                  .join(' ')}
              />
            </svg>
            {q.labels.map((name, i) => {
              const n = now.indexOf(i)
              return (
                <button
                  type="button"
                  data-place={i}
                  disabled={disabled || name === '墙'}
                  key={i}
                  aria-pressed={n >= 0}
                  aria-label={name + (n === 0 ? '，起点' : n > 0 ? '，第' + n + '步' : '')}
                  className={cx('region-plot', n >= 0 && 'visited', i === now.at(-1) && 'current')}
                  {...handlers(i, 'walk')}
                >
                  <i aria-hidden="true">{n < 0 ? '' : n === 0 ? '起' : n}</i>
                  <span>{name}</span>
                </button>
              )
            })}
          </>
        )}
        {q.kind === 'frame' && (
          <>
            {backdrop}
            {q.labels.map((word, i) => (
              <span
                key={i}
                data-place={i}
                lang={labelLang(word)}
                className={cx('region-pane', inFrame(now[0], i) && 'in')}
              >
                {word}
              </span>
            ))}
            {now[0] >= 0 && (
              <span
                className="region-viewfinder"
                aria-hidden="true"
                style={{
                  left: ((now[0] % 3) * 100) / 3 + '%',
                  top: (Math.floor(now[0] / 3) * 100) / 3 + '%',
                }}
              />
            )}
            {[0, 1, 3, 4].map((i) => (
              <button
                type="button"
                key={i}
                disabled={disabled}
                data-corner={i}
                className="region-move"
                aria-label={'框住' + corner(i) + '，' + describe(q, [i])}
                aria-pressed={now[0] === i}
                {...handlers(i, 'frame')}
              >
                <Aperture />
              </button>
            ))}
          </>
        )}
        {q.kind === 'trim' &&
          q.labels.map((word, i) => {
            const active = i >= now[0] && i <= now[1]
            return (
              <div key={i} data-place={i} className={cx('region-strip', active && 'kept')}>
                <button
                  type="button"
                  aria-label={'从第' + (i + 1) + '格开始'}
                  title="从这里开始"
                  aria-pressed={i === now[0]}
                  disabled={disabled}
                  {...handlers(i, 'head')}
                >
                  {i === now[0] ? <Scissors /> : <ChevronDown />}
                </button>
                <small>{i + 1}</small>
                <span lang={labelLang(word)}>{word}</span>
                <button
                  type="button"
                  aria-label={'到第' + (i + 1) + '格结束'}
                  title="到这里结束"
                  aria-pressed={i === now[1]}
                  disabled={disabled}
                  {...handlers(i, 'tail')}
                >
                  {i === now[1] ? <Scissors /> : <ChevronUp />}
                </button>
              </div>
            )
          })}
        {q.kind === 'beads' &&
          q.labels.map((word, i) => {
            const value = now[i],
              five = value >= 5,
              ones = value % 5
            return (
              <div key={i} className="region-wire" role="group" aria-label={word}>
                <b>{word}</b>
                <output aria-label={word + '当前数值'}>{value === -1 ? '—' : value}</output>
                {[0, 1, 2, 3, 4].map((n) => {
                  const active = n === 0 ? five : ones >= n
                  return (
                    <button
                      type="button"
                      data-place={n}
                      data-col={i}
                      aria-pressed={active}
                      key={n}
                      aria-label={word + (n === 0 ? '，上珠五' : '，下珠第' + n + '颗')}
                      disabled={disabled}
                      className={cx('region-bead', !n && 'upper')}
                      {...handlers(n, n === 0 ? 'upper' : 'lower', i)}
                    >
                      <i aria-hidden="true">{n === 0 ? '五' : n}</i>
                    </button>
                  )
                })}
                <button
                  type="button"
                  className="region-zero"
                  aria-label={word + '归零'}
                  disabled={disabled}
                  aria-pressed={value === 0}
                  onClick={() => put(setAt(slots, i, 0))}
                >
                  归零
                </button>
              </div>
            )
          })}
      </div>
      <p role="status" className="region-choice">
        {q.kind === 'beads'
          ? now.some((v) => v < 0)
            ? '每栏都要拨一次。'
            : '已经拨好 ' + now.length + ' 栏。'
          : q.kind === 'frame' && now[0] < 0
            ? '还没取景'
            : q.kind === 'trim'
              ? '留下第 ' + (now[0] + 1) + ' 至 ' + (now[1] + 1) + ' 格'
              : describe(q, now)}
      </p>
    </section>
  )
}
