import { useRef, useState, type PointerEvent, type KeyboardEvent } from 'react'
import {
  CloudRain,
  Droplet,
  Image as Frame,
  Leaf,
  Mail,
  Mountain,
  Stamp,
  Sun,
  Ticket,
  TrainFront,
  Waves,
  Minus,
  Plus,
  Undo2,
} from 'lucide-react'
import { cx } from '../lib/app'
import { Picture } from '../ui/Loading'
import { rearrange, type Move } from './engine'
import {
  type Board,
  type Kind,
  table,
  alreadyServed,
  changeTotal,
  coinValues,
  hourTick,
  leadMinutes,
  tender,
  timeText,
} from './rules'

type TableProps = {
  kind: Kind
  board: Board
  version: number
  seed: number
  disabled: boolean
  send: (action: Move) => Promise<boolean>
}
function Token({ kind, piece }: { kind: Kind; piece: number }) {
  if (kind === 'cash')
    return (
      <span className={cx('final-coin', 'coin-' + piece)} aria-hidden="true">
        {coinValues[piece]}
      </span>
    )
  if (kind === 'print') {
    const Icon = [CloudRain, Sun, Frame, Waves, Mountain, TrainFront][piece]
    return (
      <span className="final-seal" aria-hidden="true">
        <Icon />
      </span>
    )
  }
  if (kind === 'sort' && piece !== 0) {
    const Icon = [Mail, Stamp, Mail, Ticket][piece]
    return (
      <span className={'final-paper paper-' + piece} aria-hidden="true">
        <Icon />
      </span>
    )
  }
  if (kind === 'serve' && piece >= 3) {
    const Icon = piece === 3 ? Leaf : Droplet
    return (
      <span className={cx('final-cup', piece === 4 && 'water')} aria-hidden="true">
        <Icon />
      </span>
    )
  }
  // The third cell contains both ramen and a separate dumpling plate.
  // Crop to the plate so the tray cannot accidentally show an extra bowl.
  const cell = kind === 'sort' ? 0 : [1, 2, 0][piece]
  return (
    <span className={cx('final-piece', cell === 2 && 'plate')} aria-hidden="true">
      <span>
        <Picture
          image={kind === 'sort' ? 'piece-unzen' : 'piece-hakata'}
          alt=""
          draggable={false}
          style={{ left: -100 * cell + '%' }}
        />
      </span>
    </span>
  )
}
type Picked = { piece: number; source?: number }
type Touch = { x: number; y: number }
type Grip = Picked & Touch & { version: number; pointer: number; dragging: boolean }
type Float = Picked & Touch & { target: number }
const describe = (kind: Kind, board: Board, target: number) => {
  const row = board[target]
  if (!row.length) return '空'
  if (kind === 'cash') return changeTotal(board) + ' 円'
  return row.map((id) => table[kind].pieces[id]).join('、')
}
const reorder: Record<Exclude<Kind, 'time'>, number[][]> = {
  edit: [
    [2, 0, 1],
    [0, 2, 1],
  ],
  cash: [
    [0, 1, 2],
    [0, 1, 2],
  ],
  serve: [
    [3, 0, 4, 2, 1],
    [1, 2, 3, 0, 4],
  ],
  sort: [
    [0, 2, 3, 1],
    [1, 0, 2, 3],
  ],
  print: [
    [2, 1, 5, 4, 0, 3],
    [4, 0, 3, 5, 2, 1],
  ],
}
export function Workbench(props: TableProps) {
  return props.kind === 'time' ? <Bells {...props} /> : <Trays {...props} kind={props.kind} />
}
function Trays({
  kind,
  board,
  version,
  seed,
  disabled,
  send,
}: TableProps & { kind: Exclude<Kind, 'time'> }) {
  const desk = useRef<HTMLDivElement>(null)
  const grip = useRef<Grip | null>(null)
  const suppress = useRef(0)
  const [drag, float] = useState<Float | null>(null)
  const [focus, setFocus] = useState<number>(-1)
  const [notice, tell] = useState('')
  const { targets, pieces, capacity } = table[kind]
  const chosen =
    focus >= 0
      ? focus
      : Math.max(
          0,
          board.findIndex((r, i) => !r.length || (kind === 'serve' && i !== 1 && r.length < 2)),
        )
  const unique = kind === 'sort' || kind === 'print'
  const destination = (x: number, y: number) => {
    const zone = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-final-drop]')
    return zone && desk.current?.contains(zone) ? Number(zone.dataset.finalDrop) : -2
  }
  const place = (g: Picked, index: number) => {
    if (disabled || index < -1) return
    if (index === -1 && g.source === undefined) return
    const action: Move =
      index === -1
        ? { kind: 'remove', target: g.source!, piece: g.piece }
        : { kind: 'put', target: index, piece: g.piece, source: g.source }
    const next = rearrange(kind, board, action)
    if (next === board) {
      tell(
        index >= 0 && board[index].length >= capacity
          ? '这里已放满。点一下取回物件，再换一件。'
          : '这份已放好。按住拖动可换位置。',
      )
      return
    }
    tell('')
    const limit = kind === 'serve' && index === 1 ? 1 : capacity
    const empty = next.findIndex((row) => !row.length)
    // After a successful placement choose an empty position. A manual tap
    // or drag always has priority over this convenient next position.
    void send(action).then((ok) => {
      if (!ok) return
      if (index === -1) setFocus(g.source!)
      else setFocus(next[index].length < limit || empty === -1 ? index : empty)
    })
  }
  function handles(piece: number, source?: number) {
    const touch: Picked = { piece, source }
    const finish = (e: PointerEvent<HTMLButtonElement>, cancel = false) => {
      const g = grip.current
      if (!g || g.pointer !== e.pointerId) return
      grip.current = null
      float(null)
      if (!g.dragging && !cancel && g.version === version) return
      suppress.current = performance.now() + 400
      if (!cancel && g.version === version && !disabled) place(g, destination(e.clientX, e.clientY))
    }
    return {
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
        if (disabled || !e.isPrimary || e.button !== 0 || grip.current) return
        suppress.current = 0
        if (!(e.target as Element).closest('[data-final-grip]')) return
        e.currentTarget.setPointerCapture(e.pointerId)
        grip.current = {
          ...touch,
          pointer: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          version,
          dragging: false,
        }
      },
      onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
        const g = grip.current
        if (!g || g.pointer !== e.pointerId || g.version !== version) return
        if (!g.dragging && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 7) return
        g.dragging = true
        float({ ...touch, x: e.clientX, y: e.clientY, target: destination(e.clientX, e.clientY) })
      },
      onPointerUp: (e: PointerEvent<HTMLButtonElement>) => finish(e),
      onPointerCancel: (e: PointerEvent<HTMLButtonElement>) => finish(e, true),
      onLostPointerCapture: (e: PointerEvent<HTMLButtonElement>) => finish(e, true),
      onClick: () => {
        if (performance.now() < suppress.current) {
          suppress.current = 0
          return
        }
        place(touch, source === undefined ? chosen : -1)
      },
    }
  }
  return (
    <div className={cx('final-desk', 'desk-' + kind)} ref={desk}>
      {kind === 'edit' && (
        <div className="final-already">
          <span>已送到</span>
          <Token kind={kind} piece={alreadyServed(seed)} />
          <b>{alreadyServed(seed) === 0 ? '一碗拉面' : '一盘饺子'}</b>
        </div>
      )}
      {kind === 'cash' && (
        <div className="final-prices">
          <span>拉面 500 円</span>
          <span>饺子 300 円</span>
          <b>实收 {tender(seed).toLocaleString('en-US')} 円</b>
        </div>
      )}
      <div className="final-benches">
        {targets.map((name, i) => (
          <div
            key={name}
            data-final-drop={i}
            className={cx('final-place', chosen === i && 'chosen', drag?.target === i && 'lit')}
          >
            {targets.length > 1 ? (
              <button
                className="final-target"
                disabled={disabled}
                aria-pressed={chosen === i}
                aria-label={name + '，' + describe(kind, board, i)}
                onClick={() => {
                  if (performance.now() >= suppress.current) {
                    setFocus(i)
                    tell('')
                  }
                }}
              >
                {name}
                {!board[i].length && <Plus aria-hidden="true" />}
              </button>
            ) : (
              <div className="final-label">
                {name}
                {kind === 'cash' && (
                  <strong aria-live="polite">
                    {changeTotal(board).toLocaleString('en-US')} 円（{board[0].length}/8 枚）
                  </strong>
                )}
              </div>
            )}
            <div className="final-arranged">
              {board[i].map((id, pos) => (
                <button
                  key={pos + '-' + id}
                  className="final-take"
                  aria-label={'取回' + name + '的' + pieces[id] + '，第' + (pos + 1) + '件'}
                  disabled={disabled}
                  {...handles(id, i)}
                >
                  <span data-final-grip="">
                    <Token kind={kind} piece={id} />
                  </span>
                  {kind !== 'cash' && <small>{pieces[id]}</small>}
                  <Undo2 aria-hidden="true" />
                </button>
              ))}
              {targets.length === 1 && !board[i].length && (
                <span className="final-empty">
                  {kind === 'cash' ? '把硬币放到碟里' : '只补还没送到的那份'}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
      <p className="final-guide" aria-live="polite">
        {notice ||
          (targets.length > 1
            ? '先点位置，再点物件，也可直接拖动。'
            : '点下方放入，点上方取回，也可拖动。')}
      </p>
      <div
        className={cx('final-stock', drag?.target === -1 && drag.source !== undefined && 'lit')}
        data-final-drop="-1"
        role="group"
        aria-label={kind === 'cash' ? '零钱盒' : unique ? '挑选纸品或印章' : '备餐架'}
      >
        {reorder[kind][seed % 2].map((id) => {
          const location = board.findIndex((s) => s.includes(id))
          const placed = unique && location !== -1
          const count = board.flat().filter((x) => x === id).length
          return (
            <button
              key={id}
              disabled={disabled}
              className={cx('final-offer', placed && 'placed')}
              aria-label={
                pieces[id] + '，' + (placed ? '放在' + targets[location] : '放到' + targets[chosen])
              }
              {...handles(id)}
            >
              <span data-final-grip="">
                <Token kind={kind} piece={id} />
              </span>
              <span>{pieces[id]}</span>
              {count > 0 && <small aria-hidden="true">{placed ? location + 1 : '×' + count}</small>}
            </button>
          )
        })}
      </div>
      {drag && (
        <div className="final-float" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          <Token kind={kind} piece={drag.piece} />
        </div>
      )}
    </div>
  )
}

function Bells({ board, seed, disabled, send, version }: TableProps) {
  return (
    <div className="final-desk desk-time">
      <p className="final-lead">
        下午敲门，比碰头时间早 <b>{leadMinutes(seed)} 分钟</b>
      </p>
      <div className="final-clocks">
        {table.time.targets.map((label, target) => (
          <Bell
            key={label}
            label={label}
            tick={board[target][0]}
            version={version}
            disabled={disabled}
            set={(tick) => void send({ kind: 'time', target, tick })}
          />
        ))}
      </div>
      <p className="final-guide">点钟面或拖动时针。每小格半小时。</p>
    </div>
  )
}

function Bell({
  label,
  tick,
  version,
  disabled,
  set,
}: {
  label: string
  tick?: number
  version: number
  disabled: boolean
  set: (tick: number) => void
}) {
  const grip = useRef<{ id: number; version: number } | null>(null)
  const [preview, show] = useState<number>()
  const value = preview ?? tick ?? 0
  const coord = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const dx = e.clientX - box.left - box.width / 2
    const dy = e.clientY - box.top - box.height / 2
    const d = Math.hypot(dx, dy)
    return d < box.width * 0.12 || d > box.width * 0.9 ? undefined : hourTick(dx, dy)
  }
  const clear = () => {
    grip.current = null
    show(undefined)
  }
  const step = (by: number) => {
    if (!disabled) set((value + by + 24) % 24)
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    if (['ArrowLeft', 'ArrowDown'].includes(e.key)) step(-1)
    else if (['ArrowRight', 'ArrowUp'].includes(e.key)) step(1)
    else if (e.key === 'Home' || e.key === 'End') set(e.key === 'Home' ? 0 : 23)
    else return
    e.preventDefault()
  }
  return (
    <div className="final-clock">
      <b>{label}</b>
      <div
        className="final-dial"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label + '敲门时间'}
        aria-valuemin={0}
        aria-valuemax={23}
        aria-valuenow={value}
        aria-disabled={disabled}
        aria-valuetext={tick === undefined && preview === undefined ? '未设定' : timeText(value)}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          if (disabled || grip.current || !e.isPrimary || e.button !== 0) return
          grip.current = { id: e.pointerId, version }
          e.currentTarget.setPointerCapture(e.pointerId)
          show(coord(e))
        }}
        onPointerMove={(e) => {
          if (grip.current?.id === e.pointerId) show(coord(e))
        }}
        onPointerCancel={clear}
        onLostPointerCapture={clear}
        onPointerUp={(e) => {
          if (!grip.current || grip.current.id !== e.pointerId) return
          const pick = coord(e)
          if (!disabled && grip.current.version === version && pick !== undefined && pick !== tick)
            set(pick)
          clear()
        }}
      >
        <svg viewBox="0 0 112 112" aria-hidden="true">
          <circle cx="56" cy="56" r="53" fill="#fff6df" stroke="#714739" strokeWidth="4" />
          {Array.from({ length: 24 }, (_, i) => (
            <line
              key={i}
              x1="56"
              x2="56"
              y1="7"
              y2={i % 2 ? 10 : 14}
              stroke="#78523b"
              strokeWidth={i % 2 ? 1.2 : 2}
              transform={'rotate(' + i * 15 + ' 56 56)'}
            />
          ))}
          {[12, 3, 6, 9].map((hour, i) => (
            <text
              key={i}
              x={[56, 89, 56, 23][i]}
              y={[27, 61, 94, 61][i]}
              fill="#58342b"
              fontSize="14"
              textAnchor="middle"
            >
              {hour}
            </text>
          ))}
          <g opacity={tick === undefined && preview === undefined ? 0.35 : 1} strokeLinecap="round">
            <line
              x1="56"
              y1="56"
              x2="56"
              y2="17"
              stroke="#754b34"
              strokeWidth="2"
              transform={'rotate(' + (value % 2) * 180 + ' 56 56)'}
            />
            <line
              x1="56"
              y1="56"
              x2="56"
              y2="29"
              stroke="#a03322"
              strokeWidth="5"
              transform={'rotate(' + value * 15 + ' 56 56)'}
            />
            <circle cx="56" cy="56" r="4" fill="#7a3329" />
          </g>
        </svg>
      </div>
      <strong>{tick === undefined && preview === undefined ? '--:--' : timeText(value)}</strong>
      <div className="final-trim">
        <button disabled={disabled} onClick={() => step(-1)} aria-label={label + '提前半小时'}>
          <Minus />
        </button>
        <button disabled={disabled} onClick={() => step(1)} aria-label={label + '推迟半小时'}>
          <Plus />
        </button>
      </div>
    </div>
  )
}
