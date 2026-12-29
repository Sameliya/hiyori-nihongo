import { Armchair, Check, Hand, Minus, Plus, Soup, Ticket, Umbrella, Utensils } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../lib/app'
import { cached, catalog } from '../lib/resources'
import { Picture } from '../ui/Loading'
import type { SceneProps } from './Scene'
import { umbrellas } from './scenes'
import { canResubmit, selectedParts } from './session'
import './handoff-board.css'

type Point = { x: number; y: number }
type Piece = {
  id: string
  art: ReactNode
  accepts: readonly string[]
  release: (destination: string) => void
}
type Hold = Point & Piece & { pointer: number; moving: boolean; revision: string }
type Drag = Point & { id: string; over?: string; art: ReactNode }

// A grip only previews a move. Hit-test again on release, and keep the click
// synthesized by a touch drag from also activating the button underneath.
function useHandoff({ session, disabled }: SceneProps) {
  const board = useRef<HTMLDivElement>(null)
  const hold = useRef<Hold | null>(null)
  const ignoreClick = useRef(false)
  const [drag, show] = useState<Drag>()
  const [returned, markReturned] = useState(false)
  const { current } = session
  const revision = [session.seed, session.history.length, current.last, ...(current.parts || [])].join(
    '/',
  )
  function dropZone(e: PointerEvent, source: Piece) {
    const node = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-hand-zone]')
    const zone = node?.dataset.handZone
    if (node && board.current?.contains(node) && zone && source.accepts.includes(zone)) return zone
  }
  function cancel() {
    if (!hold.current) return
    hold.current = null
    ignoreClick.current = true
    show(undefined)
    markReturned(true)
  }
  useEffect(() => {
    if (disabled || (hold.current && hold.current.revision !== revision)) cancel()
  }, [disabled, revision])
  useEffect(() => {
    window.addEventListener('blur', cancel)
    document.addEventListener('visibilitychange', cancel)
    return () => {
      window.removeEventListener('blur', cancel)
      document.removeEventListener('visibilitychange', cancel)
    }
  }, [])
  function finish(e: PointerEvent, abort = false) {
    const g = hold.current
    if (!g || e.pointerId !== g.pointer) return
    if (disabled || abort || g.revision !== revision) return cancel()
    if (!g.moving) {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) >= 7) return cancel()
      hold.current = null
      return
    }
    const zone = dropZone(e, g)
    if (!zone) return cancel()
    hold.current = null
    ignoreClick.current = true
    show(undefined)
    g.release(zone)
  }
  function grip(piece: Piece, enabled = true) {
    return {
      'data-hand-source': piece.id,
      'data-hand-ready': (!disabled && enabled) || undefined,
      onPointerDown: (e: PointerEvent) => {
        if (disabled || !enabled || !e.isPrimary || e.button !== 0 || hold.current) return
        e.currentTarget.setPointerCapture(e.pointerId)
        hold.current = {
          ...piece,
          pointer: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          moving: false,
          revision,
        }
      },
      onPointerMove: (e: PointerEvent) => {
        const g = hold.current
        if (!g || e.pointerId !== g.pointer) return
        if (!g.moving && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 7) return
        g.moving = true
        show({ id: g.id, art: g.art, x: e.clientX, y: e.clientY, over: dropZone(e, g) })
      },
      onPointerUp: (e: PointerEvent) => finish(e),
      onPointerCancel: (e: PointerEvent) => finish(e, true),
      onLostPointerCapture: (e: PointerEvent) => finish(e, true),
    }
  }
  function zone(name: string) {
    return { 'data-hand-zone': name, 'data-hand-lit': drag?.over === name || undefined }
  }
  function status(idle: string, moving: string, cancelled: string) {
    return (
      <span className="handoff-status" role="status" data-returned={returned || undefined}>
        {returned ? cancelled : drag ? moving : idle}
      </span>
    )
  }
  return {
    drag,
    grip,
    zone,
    status,
    handlers: {
      ref: board,
      onPointerDownCapture: (e: PointerEvent) => {
        if (!e.isPrimary) return
        ignoreClick.current = disabled
        markReturned(false)
      },
      onClickCapture: (e: React.MouseEvent) => {
        if (disabled || (ignoreClick.current && e.detail)) {
          e.stopPropagation()
          e.preventDefault()
        } else markReturned(false)
      },
    },
    ghost:
      drag &&
      createPortal(
        <span
          className="handoff-float"
          aria-hidden="true"
          style={{ left: 'clamp(58px, ' + drag.x + 'px, 100vw - 58px)', top: drag.y }}
        >
          {drag.art}
        </span>,
        document.body,
      ),
  }
}

// Lessons can be opened from earlier downloads without the new projections.
function useArtwork(key: string) {
  const path = catalog.art[key]
  const [available, set] = useState(navigator.onLine)
  useEffect(() => {
    if (!path || navigator.onLine) return
    let active = true
    void cached(path)
      .then((r) => {
        if (r && active) set(true)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [path])
  return Boolean(path && available)
}
function RailTicket({ name }: { name: string }) {
  return (
    <span className="rail-ticket">
      <Ticket size={22} aria-hidden="true" />
      <strong lang="ja">{name}</strong>
    </span>
  )
}
export function TicketHandoff(props: SceneProps) {
  const { task, disabled, session, submit } = props
  const hand = useHandoff(props)
  // Copy only the printed name from the prompt. Seats stay anonymous, in the
  // same physical order as the two listening controls.
  const name = task.prompt.match(/「([^」]+)」/)?.[1] ?? '切符'
  const ticket = <RailTicket name={name} />
  const accepts = task.choices.filter(
    (value) => value !== session.current.last || canResubmit(props.course.day, session),
  )
  const artwork = useArtwork('handoff-seats')
  return (
    <div className="handoff-board ticket-cabin" {...hand.handlers}>
      <div className="decisions seat-options" role="group" aria-label="选择行动">
        {artwork && (
          <Picture
            image="handoff-seats"
            className="platform-card"
            draggable={false}
            alt="列车上左侧靠窗、右侧靠走道的两个空座位"
          />
        )}
        {task.choices.map((value) => (
          <button
            key={value}
            {...hand.zone(value)}
            disabled={disabled || !accepts.includes(value)}
            onClick={() => submit(value)}
            className={cx('decision', session.current.last === value && 'tried')}
          >
            <Armchair aria-hidden="true" />
            <span>{'交给' + value + '的旅客'}</span>
          </button>
        ))}
      </div>
      <div className="ticket-sill">
        <span
          className="ticket-grip"
          {...hand.grip({ id: 'ticket', art: ticket, accepts, release: submit })}
        >
          {ticket}
        </span>
        {hand.status(
          '拖票到座位，也可点座位',
          hand.drag?.over ? '松手交给' + hand.drag.over + '的旅客' : '移到座位上再松手',
          '车票已收回，还没交出',
        )}
      </div>
      {hand.ghost}
    </div>
  )
}

export function UmbrellaHandoff(props: SceneProps) {
  const { disabled, session, submit } = props
  const hand = useHandoff(props)
  const artwork = useArtwork('letter-rain')
  const usable = (color: string) =>
    color !== session.current.last || canResubmit(props.course.day, session)
  return (
    <div className="handoff-board handoff-porch" {...hand.handlers}>
      <div className="umbrella-rack" role="group" aria-label="玄关的伞架">
        {artwork ? (
          <Picture image="letter-rain" draggable={false} alt="旅舍门口，三把伞并排放在架子上" />
        ) : (
          <span aria-hidden="true" />
        )}
        {umbrellas.map((color) => (
          <button
            key={color}
            disabled={disabled || !usable(color)}
            className={cx(session.current.last === color && 'tried')}
            onClick={() => submit(color)}
            {...hand.grip(
              {
                id: color,
                accepts: ['lin'],
                release: () => submit(color),
                art: (
                  <span className="umbrella-token" data-color={color}>
                    <Umbrella />
                    {color}
                  </span>
                ),
              },
              usable(color),
            )}
          >
            <Umbrella data-color={color} aria-hidden="true" />
            <span>{color}</span>
          </button>
        ))}
      </div>
      <div className="hand-recipient" {...hand.zone('lin')}>
        <Hand size={22} aria-hidden="true" />
        <strong>林</strong>
        {hand.status(
          '拖来给林辨认，也可点伞',
          hand.drag?.over ? '松手确认' + hand.drag.id : '让林认一认',
          '伞已放回架上',
        )}
      </div>
      {hand.ghost}
    </div>
  )
}

type Dish = 'noodles' | 'dumplings'
function Portion({ src, kind }: { src: string; kind: Dish }) {
  return (
    <span className={'food-piece ' + kind} aria-hidden="true">
      {src ? <img src={src} alt="" draggable={false} /> : kind === 'noodles' ? <Soup /> : <Utensils />}
    </span>
  )
}
const bowls = ['', '一碗面', '两碗面']
const plate = '和一盘饺子'
// Projected centres in each 600 x 196 frame. Bowls are served left to right.
const centres = [[], [50], [35, 65], [23, 50, 77]]
export function KitchenHandoff(props: SceneProps) {
  const { disabled, task, session, submit, edit } = props
  const hand = useHandoff(props)
  const parts = selectedParts(task, session)
  const count = bowls.indexOf(parts[0]),
    side = !!parts[1]
  const artwork = useArtwork('handoff-kitchen')
  const [sheet, setSheet] = useState('')
  const frame = count + (side ? 3 : 0)
  const current = parts.join('')
  const add = (kind: Dish) => (kind === 'noodles' ? edit(0, bowls[count + 1]) : edit(1, plate))
  const take = (kind: Dish) => (kind === 'noodles' ? edit(0, bowls[count - 1]) : edit(1, ''))
  function supply(kind: Dish, blocked: boolean) {
    const piece = <Portion src={sheet} kind={kind} />
    return (
      <button
        className="food-supply"
        aria-label={kind === 'noodles' ? '取一碗拉面' : '取一盘饺子'}
        disabled={disabled || blocked}
        onClick={() => add(kind)}
        {...hand.grip({ id: kind, accepts: ['tray'], release: () => add(kind), art: piece }, !blocked)}
      >
        {piece}
      </button>
    )
  }
  return (
    <div className="handoff-board meal-tray" role="group" aria-label="备餐" {...hand.handlers}>
      <div className="kitchen-tray" {...hand.zone('tray')} data-tray-frame={frame}>
        {artwork && (
          <Picture
            image="handoff-kitchen"
            alt=""
            draggable={false}
            onLoad={(e) => setSheet(e.currentTarget.src)}
            onError={() => setSheet('')}
            style={{ left: -100 * (frame % 3) + '%', top: frame >= 3 ? '-100%' : '0' }}
          />
        )}
        {centres[count + Number(side)].map((x, i) => {
          const kind = i < count ? 'noodles' : 'dumplings'
          const label = kind === 'noodles' ? '取下第' + (i + 1) + '碗面' : '取下饺子'
          return (
            <button
              key={kind + i}
              aria-label={label}
              disabled={disabled}
              onClick={() => take(kind)}
              style={{ left: x + '%' }}
              {...hand.grip({
                id: 'return-' + i,
                accepts: [kind],
                release: () => take(kind),
                art: <Portion src={sheet} kind={kind} />,
              })}
            >
              {!sheet && <Portion src="" kind={kind} />}
            </button>
          )
        })}
      </div>
      {hand.status(
        '拖到托盘备餐，拖回食材处取下',
        hand.drag?.over
          ? hand.drag.over === 'tray'
            ? '松手放上托盘'
            : '松手取下'
          : '移到亮起的位置再松手',
        '已取消，托盘没变',
      )}
      <div className="row split" {...hand.zone('noodles')}>
        <span className="food-source">{supply('noodles', count >= 2)}拉面</span>
        <div className="row">
          <button
            className="icon"
            aria-label="少一碗面"
            disabled={!count || disabled}
            onClick={() => take('noodles')}
          >
            <Minus />
          </button>
          <span className="meal-count" aria-live="polite">
            {count} 碗
          </span>
          <button
            className="icon"
            aria-label="加一碗面"
            disabled={count >= 2 || disabled}
            onClick={() => add('noodles')}
          >
            <Plus />
          </button>
        </div>
      </div>
      <div className="row split" {...hand.zone('dumplings')}>
        <span className="food-source">{supply('dumplings', side)}饺子</span>
        <button
          className="chip"
          disabled={disabled}
          aria-pressed={side}
          onClick={() => edit(1, side ? '' : plate)}
        >
          {side ? (
            <>
              <Check /> 已加一盘
            </>
          ) : (
            <>
              <Plus /> 加一盘
            </>
          )}
        </button>
      </div>
      <button
        className="btn primary"
        aria-label="端上桌"
        disabled={
          !count ||
          disabled ||
          (!canResubmit(props.course.day, session) && current === session.current.last)
        }
        onClick={() => submit(current)}
      >
        端上桌{' '}
        {count > 0 && (
          <>
            <Soup />
            {count === 2 && <Soup />}
            {side && '＋饺子'}
          </>
        )}
      </button>
      {hand.ghost}
    </div>
  )
}
