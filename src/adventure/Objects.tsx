import {
  Armchair,
  Bird,
  Bus,
  CalendarDays,
  Camera,
  Cat,
  Check,
  Clock,
  CloudRain,
  Coffee,
  Compass,
  DoorOpen,
  Flashlight,
  Footprints,
  GripVertical,
  KeyRound,
  Luggage,
  Mail,
  Map,
  MapPin,
  NotebookPen,
  PanelsTopLeft,
  Plane,
  Ship,
  Signpost,
  Snowflake,
  Stamp,
  Sun,
  Ticket,
  TrainFront,
  TreeDeciduous,
  Umbrella,
  UserRound,
  Utensils,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Pieces, Dials } from '../../content/journey/types'
import { cx } from '../lib/app'
import { shuffle } from '../lib/exam'
import { cached, catalog } from '../lib/resources'
import { Picture } from '../ui/Loading'
import type { Beat } from './boards'
import type { Action } from './session'
import './objects.css'

// A scene changes how pieces are handled, never which submissions are accepted.
const guides: Record<number, Partial<Record<Beat['mode'], string>>> = {
  3: { match: '依次递给失主，也可点人名', dial: '拖信封或地图，也可点选', pack: '拖进包里，也可点选' },
  4: {
    match: '依次贴到虚线框，也可点选',
    dial: '把句尾拖到图边，也可点选',
    pick: '拖手电筒，松手照亮。也可点位置',
  },
  5: {
    dial: '拖车和便当到站，也可点选',
    order: '依次接好车程，也可点选',
    pick: '拖站牌给哥哥，也可点选',
  },
  8: {
    match: '依次放到虚线框，也可点选',
    dial: '拖到明信片上，也可点选',
    pack: '拖到左边，也可点选。其余留右边',
  },
  9: {
    pick: '拖钥匙给林，也可点选',
    match: '依次递给客人，也可点选',
    dial: '拖题签入相框，也可点选',
    pack: '把小路拖上地图，也可点选',
  },
  10: { match: '依次贴进手帐，也可点选', pack: '把天气拖到对应的窗，也可点选' },
  11: {
    dial: '拖进茶会日程，也可点选',
    order: '依次排好行程，也可点选',
    pick: '把回信拖进信封，也可点选',
  },
}
export function objectGuide(day: number | undefined, mode: Beat['mode']) {
  return day === undefined ? undefined : guides[day]?.[mode]
}

type Props = {
  day: number
  b: Beat
  guide: string
  seed: number
  last?: string
  allowRepeat: boolean
  ink: number[]
  disabled: boolean
  send: (action: Action) => void
}
const language = (text: string) => (/[ぁ-ヺ]/.test(text) ? 'ja' : 'zh-CN')
type Mark = number | LucideIcon
// These indices are cells in counter-pieces, in the authored order of *items*.
const marks: Record<number, Partial<Record<Pieces['mode'], Mark[]>>> = {
  3: { match: [UserRound, UserRound, UserRound], pack: [1, 3, 4, 0] },
  4: { match: [5, 8, 7, 6] },
  5: { order: [Plane, 9, MapPin], pick: [10, 9, 10, 10] },
  8: { match: [13, Mail, 12], pack: [12, Stamp, 12, Mail, 14] },
  9: { match: [KeyRound, KeyRound, KeyRound], pack: [TreeDeciduous, Footprints, Compass, Signpost] },
  10: { match: [17, 16, 15], pack: [18, 19, 18, 20] },
  11: { order: [22, Utensils, 23] },
}
const landmarks: Record<number, Mark[]> = {
  3: [0, 1],
  4: [Armchair, PanelsTopLeft, TreeDeciduous],
  8: [Coffee, MapPin],
  9: [UserRound, UserRound],
  10: [NotebookPen, NotebookPen, Mail],
}
const dialMarks: Record<number, Mark[]> = {
  3: [2, 3, 1],
  4: [Cat, Camera],
  5: [Plane, DoorOpen, 11],
  8: [12, 12, Ship],
  9: [TreeDeciduous, Camera],
  11: [CalendarDays, CalendarDays, 21],
}
const optionMarks: Record<string, Mark> = {
  电车: 9,
  公交车: 10,
  红信封: 2,
  蓝信封: 3,
  白鸟: Bird,
  蓝鸟: Bird,
}
// Older downloads can contain the lesson without the projected art.
const fallback: LucideIcon[] = [
  Ticket,
  Map,
  Mail,
  Mail,
  Umbrella,
  Cat,
  Cat,
  Camera,
  Camera,
  TrainFront,
  Bus,
  Utensils,
  Mail,
  Stamp,
  Mail,
  Ticket,
  Ticket,
  Footprints,
  Sun,
  CloudRain,
  Snowflake,
  Coffee,
  MapPin,
  Clock,
]

function OptionalPicture({ image, onLoad }: { image: string; onLoad?: (url: string) => void }) {
  const path = catalog.art[image]
  const [available, setAvailable] = useState(navigator.onLine)
  useEffect(() => {
    if (!path || navigator.onLine) return
    let active = true
    void cached(path)
      .then((r) => {
        if (r && active) setAvailable(true)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [path])
  if (!path || !available) return null
  return (
    <Picture
      image={image}
      alt=""
      draggable={false}
      onLoad={(e) => onLoad?.(e.currentTarget.src)}
      onError={() => setAvailable(false)}
    />
  )
}
function Piece({ src, mark }: { src: string; mark: Mark }) {
  const Icon = typeof mark === 'number' ? fallback[mark] : mark
  return (
    <span className="object-piece" aria-hidden="true">
      {typeof mark === 'number' && src ? (
        <img
          src={src}
          draggable={false}
          alt=""
          style={{
            left: -100 * (mark % 6) + '%',
            top: -100 * Math.floor(mark / 6) + '%',
          }}
        />
      ) : (
        <Icon size={24} strokeWidth={1.6} data-cell={typeof mark === 'number' ? mark : undefined} />
      )}
    </span>
  )
}

type Drop = (zone: string) => Action | undefined
type Point = { x: number; y: number }
type Grab = Point & {
  id: number
  moving: boolean
  draft: string
  content: ReactNode
  drop: Drop
}
type Preview = Point & { over?: string; content: ReactNode }

// Only the illustration captures the touch. The rest of each label still scrolls
// the page. A cancelled, stale or off-board gesture must never become a tap.
function useCounter({ disabled, send, ink, seed, last }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const hold = useRef<Grab | null>(null)
  const swallow = useRef(false)
  const [preview, show] = useState<Preview>()
  const draft = [seed, last, ...ink].join('/')
  function hit(e: PointerEvent) {
    const target = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>('[data-object-target]')
    return target && root.current?.contains(target) ? target.dataset.objectTarget : undefined
  }
  function end(e: PointerEvent, cancel = false) {
    const g = hold.current
    if (!g || g.id !== e.pointerId) return
    hold.current = null
    show(undefined)
    if (!g.moving && !cancel) return
    swallow.current = true
    if (cancel || disabled || draft !== g.draft) return
    const zone = hit(e)
    const action = zone && g.drop(zone)
    if (action) send(action)
  }
  function grip(content: ReactNode, drop: Drop, enabled = true, label?: string) {
    return (
      <span
        aria-hidden="true"
        data-object-grip={!disabled && enabled ? '' : undefined}
        onPointerDown={(e) => {
          if (disabled || !enabled || !e.isPrimary || e.button !== 0 || hold.current) return
          e.currentTarget.setPointerCapture(e.pointerId)
          hold.current = {
            id: e.pointerId,
            moving: false,
            x: e.clientX,
            y: e.clientY,
            draft,
            content: label ? (
              <>
                {content}
                <span lang={language(label)}>{label}</span>
              </>
            ) : (
              content
            ),
            drop,
          }
        }}
        onPointerMove={(e) => {
          const g = hold.current
          if (!g || e.pointerId !== g.id) return
          if (!g.moving && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6) return
          g.moving = true
          const target = hit(e)
          show({
            x: e.clientX,
            y: e.clientY,
            content: g.content,
            over: target && g.drop(target) ? target : undefined,
          })
        }}
        onPointerUp={(e) => end(e)}
        onPointerCancel={(e) => end(e, true)}
        onLostPointerCapture={(e) => end(e, true)}
      >
        {content}
      </span>
    )
  }
  function zone(key: string) {
    return { 'data-object-target': key, 'data-object-over': preview?.over === key || undefined }
  }
  return {
    grip,
    zone,
    preview,
    root,
    capture: {
      onPointerDownCapture: (e: PointerEvent) => {
        if (e.isPrimary) swallow.current = false
      },
      onClickCapture: (e: React.MouseEvent) => {
        if (e.detail && swallow.current) {
          e.preventDefault()
          e.stopPropagation()
        }
      },
    },
  }
}
type Desk = Props &
  ReturnType<typeof useCounter> & {
    piece: (mark: Mark) => ReactNode
  }

export function ObjectBoard(props: Props) {
  const { day, b, guide } = props
  const [sheet, setSheet] = useState('')
  const desk = useCounter(props)
  const { root, capture, preview } = desk
  const context = { ...props, ...desk, piece: (mark: Mark) => <Piece mark={mark} src={sheet} /> }
  const torch = day === 4 && b.mode === 'pick'
  return (
    <div
      ref={root}
      {...capture}
      className={cx(
        'object-board',
        'counter-' + day,
        'counter-' + b.mode,
        b.mode === 'pick' && 'decisions',
      )}
      role="group"
      aria-label={guide}
    >
      {!torch && (
        <span hidden>
          <OptionalPicture image="counter-pieces" onLoad={setSheet} />
        </span>
      )}
      {b.mode === 'dial' ? (
        <Slips {...context} rows={b.dials} />
      ) : b.mode === 'pick' ? (
        torch ? (
          <Courtyard {...context} items={b.items} />
        ) : (
          <Handover {...context} items={b.items} />
        )
      ) : (
        <Arrange {...context} scene={b} />
      )}
      {preview &&
        !torch &&
        createPortal(
          <span
            className="object-float"
            aria-hidden="true"
            style={{ left: 'clamp(70px, ' + preview.x + 'px, 100vw - 70px)', top: preview.y }}
          >
            {preview.content}
          </span>,
          document.body,
        )}
    </div>
  )
}

function Arrange(desk: Desk & { scene: Beat & Pieces }) {
  const {
    day,
    ink,
    scene: { items, mode, answer, slots },
    seed,
    disabled,
    send,
    zone,
    piece,
    grip,
  } = desk
  const packed = mode === 'pack'
  const deliver = day === 3 && mode === 'match'
  const full = !packed && ink.length >= answer.length
  const art = (index: number) => piece(marks[day]?.[mode]?.[index] ?? Ticket)
  const tile = (index: number): Action => ({ type: 'tile', index })
  const destination = (index: number) => {
    if (ink.includes(index)) return 'back'
    if (day === 10 && packed) return items[index].slice(0, 2)
    return 'in'
  }
  const move =
    (index: number): Drop =>
    (target) =>
      target === destination(index) ? tile(index) : undefined
  // A matching turn can append one piece. Only the next slot is live; removing
  // any placed piece uses exactly the same compaction as the original board.
  const handOut: Drop = (target) => {
    const index = items.findIndex((_, i) => target === 'owner-' + i)
    if (!full && index >= 0 && !ink.includes(index)) return tile(index)
  }
  return (
    <>
      {packed ? (
        <Pockets {...desk} items={items} art={art} />
      ) : (
        <ol className="slot-tray object-tray" aria-live="polite">
          {answer.map((_, pos) => {
            const current = ink[pos]
            const next = pos === ink.length
            const mark = landmarks[day]?.[pos]
            return (
              <li
                key={pos}
                className={cx(next && 'slot-next', current != null && 'filled')}
                {...(next ? zone('in') : {})}
              >
                <span>{slots ? slots[pos] : pos + 1}</span>
                {current == null ? (
                  <div>
                    {mark === undefined ? (
                      <MapPin size={20} />
                    ) : deliver && next ? (
                      grip(piece(mark), handOut, true, slots?.[pos])
                    ) : (
                      piece(mark)
                    )}
                    {next && <span className="object-empty">{deliver ? '递出' : '放这里'}</span>}
                  </div>
                ) : (
                  <button
                    disabled={disabled}
                    aria-label={'取回' + items[current]}
                    onClick={() => send(tile(current))}
                  >
                    {grip(deliver ? piece(mark) : art(current), move(current), true, items[current])}
                    <span lang={language(items[current])}>{items[current]}</span>
                    <X size={13} />
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      )}
      <div
        className="piece-bank object-rack"
        role="group"
        aria-label={deliver ? '失主' : mode === 'order' ? '车程和行程' : '小物件'}
        {...(day === 8 && packed ? {} : zone('back'))}
      >
        {shuffle(items.length, seed).map((i) => {
          const used = ink.includes(i)
          const lock = disabled || (full && !used)
          return (
            <button
              key={i}
              disabled={lock}
              aria-pressed={used}
              lang={language(items[i])}
              aria-label={items[i]}
              {...(deliver && !used ? zone('owner-' + i) : {})}
              onClick={() => send(tile(i))}
            >
              {used && !packed && <small aria-hidden="true">{ink.indexOf(i) + 1}</small>}
              {grip(art(i), move(i), !lock && (!used || (packed && day === 8)), items[i])}
              <span>{items[i]}</span>
              {used && packed && <Check size={15} aria-hidden="true" />}
            </button>
          )
        })}
      </div>
      <small className="board-tip">
        {packed ? '已选 ' + ink.length + ' 件' : ink.length + ' / ' + answer.length}　再点一次可取回
      </small>
    </>
  )
}

function Pockets({
  day,
  ink,
  items,
  art,
  zone,
  grip,
  send,
  disabled,
}: Desk & { items: string[]; art: (index: number) => ReactNode }) {
  const pockets =
    day === 8 ? ['左边', '右边'] : day === 10 ? ['上午', '下午'] : [day === 9 ? '林的地图' : '哥哥的包']
  const Holder = day === 3 ? Luggage : day === 9 ? Compass : day === 10 ? PanelsTopLeft : Mail
  return (
    <div className="object-pockets" aria-live="polite">
      {pockets.map((title, n) => {
        const right = day === 8 && n === 1
        const key = right ? 'back' : day === 10 ? title : 'in'
        const inside = right
          ? items.flatMap((_, i) => (ink.includes(i) ? [] : [i]))
          : day === 10
            ? ink.filter((i) => items[i].startsWith(title))
            : ink
        return (
          <div className="object-pocket" key={title} {...zone(key)}>
            <span>
              <Holder size={18} />
              {title}
              {day === 8 && '（' + inside.length + '）'}
            </span>
            <div className="object-content">
              {inside.map((i) => {
                const action: Action = { type: 'tile', index: i }
                return (
                  <button
                    key={i}
                    disabled={disabled}
                    title={items[i]}
                    aria-label={(right ? '投到左边' : '取回') + items[i]}
                    onClick={() => send(action)}
                  >
                    {grip(
                      art(i),
                      (target) => (target === (right ? 'in' : 'back') ? action : undefined),
                      true,
                      items[i],
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Slips({
  day,
  rows,
  ink,
  seed,
  disabled,
  send,
  piece,
  zone,
  grip,
}: Desk & { rows: Dials['dials'] }) {
  return (
    <>
      {rows.map(([name, ...options], row) => {
        const placed = ink[row]
        const dest = 'row-' + row
        const dial = (value: number): Action => ({ type: 'dial', row, value })
        const give: Drop = (target) => {
          const selected = options.findIndex((_, i) => target === dest + '-' + i)
          if (selected >= 0 && selected !== placed) return dial(selected)
        }
        return (
          <div className="dial-row object-line" key={name} role="group" aria-label={name}>
            <div className="object-line-head" {...zone(dest)}>
              {grip(piece(dialMarks[day][row]), give, true, name)}
              <strong lang={language(name)}>{name}</strong>
              <span
                className="object-line-result"
                aria-live="polite"
                lang={language(options[placed] || '')}
              >
                {placed >= 0 ? options[placed] : '　'}
              </span>
            </div>
            <div className="object-line-choices">
              {shuffle(options.length, seed + row * 37).map((value) => {
                const label = options[value]
                const selected = placed === value
                return (
                  <button
                    key={value}
                    disabled={disabled}
                    lang={language(label)}
                    aria-pressed={selected}
                    onClick={() => send(dial(value))}
                    {...zone(dest + '-' + value)}
                  >
                    <span
                      className={cx(label === '蓝鸟' && 'blue-bird', label === '白鸟' && 'white-bird')}
                    >
                      {grip(
                        piece(optionMarks[label] ?? GripVertical),
                        (target) => (target === dest && !selected ? dial(value) : undefined),
                        !selected,
                        label,
                      )}
                    </span>
                    {label}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </>
  )
}

function Handover({
  day,
  items,
  guide,
  seed,
  disabled,
  last,
  allowRepeat,
  send,
  grip,
  zone,
  piece,
}: Desk & { items: string[] }) {
  const Receiver = day === 9 ? KeyRound : day === 5 ? Signpost : Mail
  return (
    <>
      <div className="object-receiver" {...zone('give')}>
        <Receiver size={26} />
        {guide}
      </div>
      <div className="object-choices">
        {shuffle(items.length, seed).map((i) => {
          const label = items[i],
            tried = last === label
          const action: Action = { type: 'answer', value: label }
          return (
            <button
              key={i}
              lang={language(label)}
              disabled={disabled || (tried && !allowRepeat)}
              className={cx('decision', tried && 'tried')}
              onClick={() => send(action)}
            >
              {grip(
                piece(marks[day]?.pick?.[i] ?? Receiver),
                (target) => (target === 'give' ? action : undefined),
                !tried || allowRepeat,
                label,
              )}
              {label}
            </button>
          )
        })}
      </div>
    </>
  )
}

// Relative to the 16:10 courtyard projection, in item order. The light starts
// off the chair, follows the finger, and never grades a location on hover.
const positions = [
  [47, 52],
  [47, 78],
  [74, 71],
  [44, 21],
]
function Courtyard({
  items,
  guide,
  disabled,
  last,
  allowRepeat,
  send,
  grip,
  zone,
  preview,
}: Desk & { items: string[] }) {
  const stage = useRef<HTMLDivElement>(null)
  const bounds = stage.current?.getBoundingClientRect()
  const [x, y] =
    preview && bounds
      ? [(100 * (preview.x - bounds.x)) / bounds.width, (100 * (preview.y - bounds.y)) / bounds.height]
      : [14, 73]
  const aim: Drop = (target) => {
    const i = items.findIndex((label, n) => target === 'light-' + n && (allowRepeat || label !== last))
    if (i >= 0) return { type: 'answer', value: items[i] }
  }
  return (
    <>
      <div className="object-light-guide">{guide}</div>
      <div className="object-yard" ref={stage}>
        <Armchair className="object-chair" aria-hidden="true" />
        <OptionalPicture image="counter-courtyard" />
        <span
          className="object-shade"
          aria-hidden="true"
          style={{
            background:
              'radial-gradient(circle at ' +
              x +
              '% ' +
              y +
              '%, transparent 18px, #111b3030 36px, #111b3080 75px)',
          }}
        />
        {items.map((label, i) => (
          <button
            key={label}
            aria-label={label}
            {...zone('light-' + i)}
            disabled={disabled || (!allowRepeat && label === last)}
            className={cx('decision', label === last && 'tried')}
            style={{ left: positions[i][0] + '%', top: positions[i][1] + '%' }}
            onClick={() => send({ type: 'answer', value: label })}
          >
            <span className="object-chair-name">椅子</span>
            {label.slice(2)}
          </button>
        ))}
        <span
          className={cx('object-torch', !!preview && 'aiming')}
          style={{ left: x + '%', top: y + '%' }}
        >
          {grip(<Flashlight size={30} strokeWidth={1.8} />, aim)}
        </span>
      </div>
    </>
  )
}
