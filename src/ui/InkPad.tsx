import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Eye, EyeOff, Play, RotateCcw, Undo2 } from 'lucide-react'
import type { Kana } from '../data/kana'
import {
  assessBlindWriting,
  assessInk,
  type InkMode,
  type InkReview,
  type Drawing,
  type Pt,
} from '../lib/ink'
import { AudioButton } from './AudioButton'
import './ink-pad.css'

const CELL = 109
type Props = { item: Kana; onDone: (mode: InkMode) => void }
function targets(cells: string[][]) {
  return cells.flatMap((strokes, cellIndex) =>
    strokes.map((d) => {
      // Detached geometry is also available in recall mode, where no guide is in the DOM.
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute('d', d)
      const length = path.getTotalLength()
      return Array.from({ length: 96 }, (_, i) => {
        const p = path.getPointAtLength((length * i) / 95)
        return { x: p.x + cellIndex * CELL, y: p.y }
      })
    }),
  )
}

function cue(item: Kana) {
  // Several morae sound identical. Say which row supplied the consonant without
  // revealing the written answer or treating two spellings as distinct sounds.
  const head = item.glyph[0]
  const variant = 'ぢづヂヅ'.includes(head)
    ? ' · た行浊音'
    : 'じずジズ'.includes(head)
      ? ' · さ行浊音'
      : ''
  return item.romaji + variant
}

export function InkPad({ item, onDone }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const ptr = useRef<number | null>(null)
  const ink = useRef<Pt[]>([])
  const [guided, setGuided] = useState<Drawing>([])
  const [free, setFree] = useState<Drawing>([])
  const [mode, setMode] = useState<InkMode>('描红')
  const [review, setReview] = useState<InkReview>()
  const [overlay, setOverlay] = useState(false)
  const [message, setMessage] = useState('')
  const [demo, setDemo] = useState(-1)
  const blind = mode === '盲写'
  const cells = item.strokes,
    lines = cells.flat()
  const guides = useMemo(() => targets(item.strokes), [item])
  const strokes = blind ? free : guided
  const n = strokes.length,
    done = blind ? Boolean(review?.ok) : n === lines.length
  const size = cells.length * CELL
  // Scrolling is intentionally disabled *on* the drawing surface. Keep the
  // entire surface above the tab bar before the learner puts a finger down.
  useEffect(() => {
    function fit() {
      const el = canvas.current
      if (!el || ptr.current !== null || innerWidth > 849) return
      const box = el.getBoundingClientRect()
      const head = (document.querySelector('.topbar')?.getBoundingClientRect().bottom || 56) + 8
      const foot =
        Math.min(
          window.visualViewport?.height || innerHeight,
          document.querySelector('.main-nav')?.getBoundingClientRect().top || innerHeight,
        ) - 8
      if (box.bottom > foot || box.top < head) {
        const pad = Math.max(0, (foot - head - box.height) * 0.54)
        window.scrollBy({ top: Math.round(box.top - head - pad), behavior: 'instant' })
      }
    }
    const frame = requestAnimationFrame(fit)
    window.visualViewport?.addEventListener('resize', fit)
    return () => {
      cancelAnimationFrame(frame)
      window.visualViewport?.removeEventListener('resize', fit)
    }
  }, [item.glyph, mode])
  const step = demo >= 0 ? demo : n
  const shift = (index: number) => (index >= cells[0].length ? CELL : 0)
  const point = (e: { clientX: number; clientY: number }, rect: DOMRect) => ({
    x: ((e.clientX - rect.left) / rect.width) * size,
    y: ((e.clientY - rect.top) / rect.height) * CELL,
  })
  function draw(temp: Pt[] = []) {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.setTransform(5, 0, 0, 5, 0, 0)
    ctx.clearRect(0, 0, size, CELL)
    ctx.lineWidth = 4.1
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    if (demo >= 0) return
    for (const [index, line] of [...strokes, temp].entries()) {
      if (line.length < 2) continue
      ctx.beginPath()
      ctx.moveTo(line[0].x, line[0].y)
      for (const p of line.slice(1)) ctx.lineTo(p.x, p.y)
      ctx.strokeStyle = blind && review?.stroke === index ? '#bd3e27' : '#223e49'
      ctx.stroke()
    }
  }
  useEffect(() => {
    draw()
  }, [strokes, demo, review, mode])
  useEffect(() => {
    if (demo < 0) return
    const timer = setTimeout(() => setDemo(demo + 1 === lines.length ? -1 : demo + 1), 1050)
    return () => clearTimeout(timer)
  }, [demo, lines.length])
  function start(e: PointerEvent<HTMLCanvasElement>) {
    if (done || demo >= 0 || ptr.current !== null || e.button !== 0) return
    if (blind && n >= lines.length + 3) {
      setMessage('笔画有些多，先检查字形，或撤回最后一笔。')
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    ptr.current = e.pointerId
    ink.current = [point(e, e.currentTarget.getBoundingClientRect())]
    setMessage('')
    if (blind) {
      setOverlay(false)
      setReview(undefined)
    }
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    if (ptr.current !== e.pointerId) return
    const rect = e.currentTarget.getBoundingClientRect()
    const events = e.nativeEvent.getCoalescedEvents?.() || []
    for (const event of events.length ? events : [e.nativeEvent]) {
      const p = point(event, rect)
      const prev = ink.current.at(-1)!
      if (Math.hypot(prev.x - p.x, prev.y - p.y) > 0.32) ink.current.push(p)
    }
    draw(ink.current)
  }
  function finish(e: PointerEvent<HTMLCanvasElement>) {
    if (ptr.current !== e.pointerId) return
    move(e)
    ptr.current = null
    const stroke = ink.current
    ink.current = []
    if (blind) {
      if (stroke.length < 2) {
        setMessage('刚才只点到一下。请落笔后拖动，再抬笔。')
        return
      }
      setFree([...free, stroke])
      return
    }
    const err = assessInk(stroke, guides[n])
    if (err) {
      draw()
      setMessage(err)
      return
    }
    setGuided([...guided, stroke])
    if (n + 1 === lines.length) onDone('描红')
  }
  function resetAction() {
    ptr.current = null
    ink.current = []
    setMessage('')
    setDemo(-1)
    setOverlay(false)
  }
  function update(next: Drawing) {
    resetAction()
    if (blind) {
      setFree(next)
      setReview(undefined)
    } else setGuided(next)
  }
  function check() {
    const result = assessBlindWriting(free, guides, item.glyph === 'っ' || item.glyph === 'ッ')
    setMessage('')
    setReview(result)
    setOverlay(!!result.overlay)
    if (result.ok) onDone('盲写')
  }
  const first = guides[step]?.[0]
  const alignment = review?.overlay
  const note =
    message ||
    (blind
      ? review?.note ||
        (cells.length > 1
          ? '先写左格，再在右格写小字。写好后检查整组。'
          : '凭记忆写完再检查，字写偏一点也没关系。')
      : done
        ? '笔顺和方向都对了。关掉范字，试试盲写。'
        : demo >= 0
          ? '留意起笔和收笔方向。'
          : '从红点起笔，用鼠标或手指沿红线写。')
  return (
    <section className="ink-area ink-practice" data-mode={blind ? 'blind' : 'trace'}>
      <div className="segments ink-modes" aria-label="书写方式">
        {(['描红', '盲写'] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => {
              resetAction()
              setMode(m)
            }}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="row split ink-progress">
        {blind ? (
          <>
            <div className="row">
              <AudioButton icon label="重听目标音" text={item.sound} />
              <strong>{cue(item)}</strong>
            </div>
            <span className="small">{done ? '盲写完成' : '已写 ' + n + ' 笔'}</span>
          </>
        ) : (
          <>
            <strong>{done ? '描红完成' : '第 ' + (step + 1) + ' / ' + lines.length + ' 笔'}</strong>
            <button
              type="button"
              className="link"
              onClick={() => {
                setMessage('')
                setDemo(demo < 0 ? 0 : -1)
              }}
            >
              <Play size={15} />
              {demo < 0 ? '笔顺示范' : '结束示范'}
            </button>
          </>
        )}
      </div>
      <div
        className={'ink' + (cells.length > 1 ? ' paired' : '')}
        style={{ aspectRatio: size + '/109', maxWidth: size * 2.35 }}
      >
        {!blind && (
          <svg viewBox={'0 0 ' + size + ' 109'} aria-hidden>
            {cells.map((_, i) => (
              <path
                key={i}
                transform={'translate(' + i * 109 + ')'}
                d="M54.5 0V109M0 54.5H109M0 0L109 109M0 109L109 0"
                stroke="#dcd4c4"
                strokeWidth=".48"
                strokeDasharray="2 2"
              />
            ))}
            {lines.map((d, i) => (
              <path
                key={i}
                data-stroke={i + 1}
                d={d}
                fill="none"
                transform={'translate(' + shift(i) + ')'}
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                stroke={step === i ? '#f7b6aa' : demo > i ? '#223e49' : '#e5dfd3'}
              />
            ))}
            {demo >= 0 && (
              <path
                key={demo}
                d={lines[demo]}
                transform={'translate(' + shift(demo) + ')'}
                className="ink-demo"
                fill="none"
                stroke="#c8452c"
                strokeWidth="4.2"
                pathLength="1"
                strokeDasharray="1"
                strokeLinecap="round"
              />
            )}
            {first && <circle cx={first.x} cy={first.y} r="3.2" fill="#db482e" />}
          </svg>
        )}
        <canvas
          ref={canvas}
          width={size * 5}
          height={545}
          aria-label={blind ? cue(item) + ' 假名盲写板' : item.glyph + ' 手写描红板'}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={(e) => {
            if (ptr.current === e.pointerId) {
              ptr.current = null
              ink.current = []
              draw()
            }
          }}
        />
        {blind && overlay && review && (
          <svg className="ink-comp" viewBox={'0 0 ' + size + ' 109'} aria-hidden>
            <g
              transform={
                alignment
                  ? 'translate(' + alignment.dx + ' ' + alignment.dy + ') scale(' + alignment.scale + ')'
                  : undefined
              }
            >
              {lines.map((d, i) => (
                <path
                  key={i}
                  d={d}
                  fill="none"
                  transform={'translate(' + shift(i) + ')'}
                  strokeWidth="1.5"
                  strokeDasharray="2.5 2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  stroke={review.stroke === i ? '#922d19' : '#168879'}
                />
              ))}
            </g>
          </svg>
        )}
      </div>
      <div className="row center wrap ink-actions">
        <button
          type="button"
          className="link"
          disabled={!n || demo >= 0}
          onClick={() => update(strokes.slice(0, -1))}
        >
          <Undo2 size={16} />
          撤回
        </button>
        <button type="button" className="link" onClick={() => update([])}>
          <RotateCcw size={15} />
          重写
        </button>
        {blind &&
          (!review ? (
            <button type="button" className="btn primary" disabled={!n} onClick={check}>
              检查字形
            </button>
          ) : (
            <button
              type="button"
              className="link"
              aria-pressed={overlay}
              onClick={() => setOverlay(!overlay)}
            >
              {overlay ? <EyeOff /> : <Eye />}
              {overlay ? '隐藏范字' : '叠加范字'}
            </button>
          ))}
      </div>
      <p role="status" className={message || (blind && review && !review.ok) ? 'warning' : 'muted'}>
        {note}
      </p>
      {blind && review && overlay && (
        <p className="small muted">虚线是范字{alignment ? '，已随笔迹位置和大小对齐' : ''}。</p>
      )}
    </section>
  )
}
