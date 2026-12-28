import { Downloads } from '../ui/Downloads'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Circle,
  Crosshair,
  Flag,
  Focus,
  List,
  TrainFront,
  Minus,
  Plus,
  Star,
  Swords,
  Trophy,
} from 'lucide-react'
import { routes, region, dayLabel, type Region } from '../lib/course'
import { useLesson, directory as lessons } from '../lib/resources'
import { Picture, Loading } from '../ui/Loading'
import { Japanese, TeachingText } from '../ui/Japanese'
import { cx, dayPath, useApp } from '../lib/app'
import { SymbolOf, Stamp } from '../ui/Emblem'
import { completed, dateKey, dayDone, due, stepNames } from '../lib/profile'
import { Modal } from '../ui/Modal'
import { Errand } from '../ui/Errand'
import { AudioButton } from '../ui/AudioButton'
import { stop } from '../lib/voice'
import chart from '../data/railway.json'
import './map.css'

export const art = ['kyushu', 'kansai', 'chubu', 'kanto', 'tokyo']
export const captions = [
  '海边的红色鸟居、城楼和樱花',
  '沿河的町屋、五重塔和红枫',
  '雪山下的合掌屋',
  '海岬灯塔和沿岸电车',
  '晚霞里的铁塔与高架列车',
]
const chunks = [
  [1, 8],
  [16, 22, 29],
  [36, 43, 49, 55],
  [61, 67, 73, 79],
  [86, 93],
]
type Pt = [number, number]
const land = chart.wide as Pt[][]
const mobile = chart.compact as Pt[]
function daysOnPage(r: Region, part: number) {
  const starts = chunks[routes.indexOf(r)]
  const last = starts[part + 1] ?? r.end + 1
  return Array.from({ length: last - starts[part] }, (_, i) => starts[part] + i)
}
// Identical to the spline used for the physical rail bed in models/rail.py.
function curve(points: Pt[], i: number) {
  const a = points[i],
    b = points[i + 1]
  const start = points[i - 1] ?? a.map((x, k) => x + 0.94 * (x - b[k]))
  const end = points[i + 2] ?? b.map((x, k) => x + 0.99 * (x - a[k]))
  const c = a.map((x, k) => x + (b[k] - start[k]) / 6)
  const d = b.map((x, k) => x - (end[k] - a[k]) / 6)
  return 'M' + a.join(' ') + ' C' + c.join(' ') + ' ' + d.join(' ') + ' ' + b.join(' ')
}
// Reserve space for both assessments before placing the guide. The station centres
// stay attached to the rails even when a different label has to move.
function placeSigns(root: HTMLElement, edge: DOMRect) {
  const taken = Array.from(root.querySelectorAll<HTMLButtonElement>('.pin'), (el) =>
    el.getBoundingClientRect(),
  )
  for (const tag of root.querySelectorAll<HTMLButtonElement>('.boss-tag')) {
    const pin = tag.parentElement?.querySelector<HTMLButtonElement>('.pin')
    if (!pin || !pin.offsetWidth) continue
    const anchor = pin.getBoundingClientRect()
    const scale = anchor.width / pin.offsetWidth
    if (!scale) continue
    const w = tag.offsetWidth * scale,
      h = tag.offsetHeight * scale
    const cx = anchor.x + anchor.width / 2,
      cy = anchor.y + anchor.height / 2
    const gap = 8 * scale,
      x = Math.min(edge.right - w - 4, Math.max(edge.left + 4, cx - w / 2))
    const sides = [
      [x, anchor.bottom + gap],
      [x, anchor.top - h - gap],
      [anchor.left - w - gap, cy - h / 2],
      [anchor.right + gap, cy - h / 2],
      [x - w * 0.33, anchor.bottom + gap],
      [x + w * 0.33, anchor.bottom + gap],
    ]
    const best = sides.find(
      ([l, t]) =>
        l > edge.left + 1 &&
        t > edge.top + 1 &&
        l + w < edge.right - 1 &&
        t + h < edge.bottom - 1 &&
        taken.every(
          (r) => l + w + 4 <= r.left || l >= r.right + 4 || t + h + 4 <= r.top || t >= r.bottom + 4,
        ),
    )
    // An offscreen stop must move with the chart, never stick to the visible edge.
    const [left, top] =
      best && cx >= edge.left && cx <= edge.right && cy >= edge.top && cy <= edge.bottom
        ? best
        : [cx - w / 2, anchor.bottom + gap]
    tag.style.left = (left + w / 2 - anchor.x) / scale + 'px'
    tag.style.top = (top - anchor.y) / scale + 'px'
    taken.push(new DOMRect(left, top, w, h))
  }
}

function Scene({
  day,
  choose,
  onSide,
  completedHere,
}: {
  day: number
  choose: (n: number) => void
  onSide: () => void
  completedHere: number
}) {
  const { p, go } = useApp()
  const r = region(day),
    ix = routes.indexOf(r)
  const part = chunks[ix].findLastIndex((n) => day >= n)
  const range = daysOnPage(r, part)
  const [zoom, setZoom] = useState(1),
    [move, setMove] = useState<Pt>([0, 0]),
    [dragging, drag] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const [small, setSmall] = useState(innerWidth < 630)
  const start = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null)
  const lastPan = useRef(-Infinity)
  const pinch = useRef<{ x: number; y: number; span: number } | null>(null)
  // Use the rendered transform, including any unfinished button zoom, to anchor
  // the same patch of track under the midpoint of two moving fingers.
  useEffect(() => {
    const surface = area.current!
    const world = surface.querySelector<HTMLElement>('.canvas-world')!
    function pair(event: TouchEvent) {
      if (event.touches.length !== 2) return null
      const [a, b] = Array.from(event.touches)
      if (![a, b].every((t) => t.target instanceof Node && surface.contains(t.target))) return null
      return {
        x: (a.clientX + b.clientX) / 2,
        y: (a.clientY + b.clientY) / 2,
        span: Math.max(1, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY)),
      }
    }
    function begin(event: TouchEvent) {
      const two = pair(event)
      if (!two) return
      if (event.cancelable) event.preventDefault()
      const bounds = world.getBoundingClientRect()
      const screen = surface.getBoundingClientRect()
      pinch.current = {
        x: (two.x - bounds.left) / bounds.width - 0.5,
        y: (two.y - bounds.top) / bounds.height - 0.5,
        span: (two.span * screen.width) / bounds.width,
      }
      start.current = null
      drag(true)
      update(event)
    }
    function update(event: TouchEvent) {
      const source = pinch.current
      if (!source) return
      if (event.cancelable) event.preventDefault()
      const two = pair(event)
      if (!two) return
      const frame = surface.getBoundingClientRect()
      const z = Math.max(1, Math.min(2.5, two.span / source.span))
      setZoom(z)
      setMove(
        bounded(
          two.x - frame.left - frame.width * (0.5 + source.x * z),
          two.y - frame.top - frame.height * (0.5 + source.y * z),
          z,
        ),
      )
    }
    function finishPinch(event: TouchEvent) {
      if (!pinch.current) return
      if (event.cancelable) event.preventDefault()
      if (event.touches.length === 2 && event.type === 'touchend') return begin(event)
      pinch.current = null
      lastPan.current = event.timeStamp
      drag(false)
    }
    function stopGesture() {
      start.current = null
      pinch.current = null
      drag(false)
    }
    surface.addEventListener('touchstart', begin, { passive: false })
    surface.addEventListener('touchmove', update, { passive: false })
    surface.addEventListener('touchend', finishPinch, { passive: false })
    surface.addEventListener('touchcancel', finishPinch, { passive: false })
    window.addEventListener('blur', stopGesture)
    return () => {
      surface.removeEventListener('touchstart', begin)
      surface.removeEventListener('touchmove', update)
      surface.removeEventListener('touchend', finishPinch)
      surface.removeEventListener('touchcancel', finishPinch)
      window.removeEventListener('blur', stopGesture)
      stopGesture()
    }
  }, [ix, part, small])
  // A browser may suppress the first click after a fast touch drag. Handle
  // only a complete, stationary tap on a map button during that interval.
  useEffect(() => {
    const scene = area.current?.parentElement
    if (!scene) return
    let tap: { button: HTMLButtonElement; x: number; y: number; started: number } | null = null
    function cancel() {
      tap = null
    }
    function begin(e: TouchEvent) {
      cancel()
      if (e.touches.length !== 1 || e.timeStamp - lastPan.current > 420) return
      const button = e.target instanceof Element ? e.target.closest('button') : null
      if (!button || button.disabled) return
      const t = e.touches[0]
      tap = { button, x: t.clientX, y: t.clientY, started: e.timeStamp }
    }
    function track(e: TouchEvent) {
      if (!tap) return
      const t = e.touches[0]
      if (e.touches.length !== 1 || Math.hypot(t.clientX - tap.x, t.clientY - tap.y) > 8) cancel()
    }
    function activate(e: TouchEvent) {
      const press = tap
      cancel()
      if (
        !press ||
        e.touches.length ||
        !e.cancelable ||
        e.defaultPrevented ||
        e.timeStamp - press.started > 350
      )
        return
      const t = e.changedTouches[0]
      if (
        !t ||
        Math.hypot(t.clientX - press.x, t.clientY - press.y) > 8 ||
        !press.button.contains(document.elementFromPoint(t.clientX, t.clientY))
      )
        return
      e.preventDefault()
      press.button.click()
    }
    scene.addEventListener('touchstart', begin, { passive: true })
    scene.addEventListener('touchmove', track, { passive: true })
    scene.addEventListener('touchcancel', cancel)
    scene.addEventListener('touchend', activate, { passive: false })
    return () => {
      scene.removeEventListener('touchstart', begin)
      scene.removeEventListener('touchmove', track)
      scene.removeEventListener('touchcancel', cancel)
      scene.removeEventListener('touchend', activate)
    }
  }, [])
  const nodes = small ? mobile : land[ix]
  const selected = nodes[range.indexOf(day)]
  useLayoutEffect(() => {
    const root = area.current?.parentElement
    const avatar = root?.querySelector<HTMLElement>('.pin-shiba')
    const marker = root?.querySelector<HTMLElement>('.active-pin .pin')
    if (!root || !avatar || !marker) return
    const place = () => {
      const anchor = marker.getBoundingClientRect()
      const margin = area.current!.getBoundingClientRect()
      placeSigns(root, margin)
      const obstacles = [
        ...root.querySelectorAll<HTMLElement>(
          '.pin:not([aria-pressed=true]),.boss-tag,.region-tag,.map-range,.zoom-tools,.locate',
        ),
      ]
        .map((el) => el.getBoundingClientRect())
        .filter((rect) => rect.width > 0)
      const scale = anchor.width / marker.offsetWidth
      const middle = anchor.left + anchor.width / 2
      for (const width of [small ? 60 : Math.min(96, root.clientWidth * 0.103), small ? 44 : 60, 36]) {
        const h = width * scale
        const x = middle - h / 2,
          y = anchor.top - h + anchor.height * 0.16
        const shift = anchor.width * 0.5 + 5 * scale
        const placements = [
          [x, y],
          [x - h * 0.45, y],
          [x + h * 0.45, y],
          [middle - shift - h, anchor.top - h * 0.4],
          [middle + shift, anchor.top - h * 0.4],
          [x, anchor.bottom + 4],
        ]
        // A pair of adjoining exam signs can occupy all the usual positions.
        // Search around the same stop before reducing the guide's size.
        const separation = shift + h / 2
        for (const dy of [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1]) {
          const center = anchor.y + anchor.height / 2 - h / 2
          for (const side of [-1, 1]) {
            placements.push([x + side * separation, center + dy * separation])
            if (Math.abs(dy) < 1) placements.push([x + dy * separation, center + side * separation])
          }
        }
        for (const [left, top] of placements) {
          if (
            left < margin.left + 2 ||
            left + h > margin.right - 2 ||
            top < margin.top + 3 ||
            top + h > margin.bottom - 3
          )
            continue
          if (
            obstacles.some(
              (o) =>
                left + h + 2 > o.left && o.right + 2 > left && top + h + 2 > o.top && o.bottom + 2 > top,
            )
          )
            continue
          Object.assign(avatar.style, {
            width: width + 'px',
            height: width + 'px',
            top: (top - anchor.top) / scale + 'px',
            left: (left - anchor.left) / scale + 'px',
            bottom: 'auto',
            transform: 'none',
            visibility: 'visible',
          })
          return
        }
      }
      avatar.style.visibility = 'hidden'
    }
    const sizing = new ResizeObserver(place)
    sizing.observe(root)
    place()
    const settle = setTimeout(place, 240)
    return () => {
      clearTimeout(settle)
      sizing.disconnect()
    }
  }, [day, small, zoom, move])
  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      setSmall(entries[0].contentRect.width < 575)
    })
    observer.observe(area.current!)
    return () => observer.disconnect()
  }, [])
  // A new route needs the whole map. Inside one route keep the chosen zoom
  // and only bring the newly selected stop back into view.
  const priorRoute = useRef({ ix, part })
  useLayoutEffect(() => {
    const changed = priorRoute.current.ix !== ix || priorRoute.current.part !== part
    priorRoute.current = { ix, part }
    if (changed) onZoom(1)
    else if (zoom > 1) onZoom(zoom)
  }, [day, small, ix, part])
  function bounded(x: number, y: number, z: number): Pt {
    const a = area.current!,
      clamp = (v: number, b: number) => Math.max(-b, Math.min(b, v))
    return [clamp(x, a.clientWidth * (z - 1) * 0.5), clamp(y, a.clientHeight * (z - 1) * 0.5)]
  }
  function onZoom(z: number) {
    const a = area.current!
    const newZ = Math.max(1, Math.min(2.5, z))
    setZoom(newZ)
    setMove(
      bounded(
        a.clientWidth * (0.5 - selected[0] / 100) * newZ,
        a.clientHeight * (0.5 - selected[1] / 100) * newZ,
        newZ,
      ),
    )
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (
      zoom === 1 ||
      !e.isPrimary ||
      pinch.current ||
      e.button !== 0 ||
      (e.target as Element).closest('button')
    )
      return
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = { x: e.clientX, y: e.clientY, dx: move[0], dy: move[1] }
    drag(true)
  }
  function pan(e: PointerEvent<HTMLDivElement>) {
    if (!pinch.current && e.isPrimary && start.current) {
      const a = start.current
      setMove(bounded(e.clientX - a.x + a.dx, e.clientY - a.y + a.dy, zoom))
    }
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    if (pinch.current || !e.isPrimary) return
    if (
      e.pointerType === 'touch' &&
      e.type === 'pointerup' &&
      start.current &&
      Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8
    )
      lastPan.current = e.timeStamp
    drag(false)
    start.current = null
  }
  return (
    <div
      className={cx('map-scene', small && 'compact-chart')}
      data-light={['morning', 'sunset', 'mist', 'dusk'][part]}
    >
      <div
        className={cx('terrain', zoom > 1 && 'draggable', dragging && 'dragging')}
        ref={area}
        onFocusCapture={(event) => {
          const focused = event.target
          if (!(focused instanceof HTMLButtonElement) || !focused.matches(':focus-visible')) return
          const view = event.currentTarget
          view.scrollTop = view.scrollLeft = 0
          const parent = view.getBoundingClientRect(),
            box = focused.getBoundingClientRect()
          if (
            zoom > 1 &&
            (box.left < parent.left + 3 ||
              box.right > parent.right - 3 ||
              box.top < parent.top + 3 ||
              box.bottom > parent.bottom - 3)
          )
            onZoom(1)
          requestAnimationFrame(() => {
            if (!focused.isConnected) return
            const rect = focused.getBoundingClientRect()
            if (rect.top < 72 || rect.bottom > innerHeight - (innerWidth <= 840 ? 74 : 8))
              focused.scrollIntoView({ block: 'center', behavior: 'instant' })
          })
        }}
        style={{ aspectRatio: small ? chart.compactRatio : chart.ratio }}
        onPointerDown={down}
        onPointerMove={pan}
        onPointerCancel={finish}
        onPointerUp={finish}
      >
        <div
          className="canvas-world"
          style={{ transform: `translate(${move[0]}px,${move[1]}px) scale(${zoom})` }}
        >
          <Picture
            image={art[ix] + (small ? '-square' : '')}
            key={art[ix] + (small ? '-square' : '')}
            fetchPriority="high"
            className="landscape"
            alt={r.zone + '，' + captions[ix]}
            draggable={false}
          />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="trail" aria-hidden>
            {range
              .slice(0, -1)
              .map(
                (n, i) =>
                  dayDone(p, n) && (
                    <path
                      key={n}
                      d={curve(nodes, i)}
                      stroke="#146252"
                      strokeWidth="4"
                      vectorEffect="non-scaling-stroke"
                      strokeLinecap="round"
                    />
                  ),
              )}
          </svg>
          {range.map((n, i) => {
            const [x, y] = nodes[i],
              active = n === day,
              complete = dayDone(p, n)
            const special = n % 7 === 0 || n === r.end
            return (
              <div
                key={n}
                className={cx(
                  'pin-wrap',
                  active && 'active-pin',
                  special && 'special-pin',
                  complete && 'complete-pin',
                )}
                style={{
                  left: x + '%',
                  top: y + '%',
                  transform: 'translate(-50%,-50%) scale(' + 1 / Math.pow(zoom, 0.72) + ')',
                }}
              >
                {active && (
                  <Picture
                    image="haru"
                    className={cx('pin-shiba', y < 30 && 'aside-shiba')}
                    alt="旅伴小晴"
                    draggable={false}
                  />
                )}
                <button
                  className="pin"
                  aria-pressed={active}
                  aria-label={dayLabel(n) + ' ' + lessons[n - 1].title}
                  title={dayLabel(n) + ' · ' + lessons[n - 1].title + (complete ? '（已学完）' : '')}
                  aria-description={complete ? '已学完' : active ? '再按一次进入这课' : '查看课程'}
                  onClick={() => (active ? go(dayPath(n)) : choose(n))}
                >
                  {String(n).padStart(2, '0')}
                  {complete && <Check aria-label="已学完" />}
                </button>
                {special && (
                  <button
                    className="boss-tag"
                    onClick={() => go('exam/' + (n === r.end ? r.level : 'boss' + n))}
                  >
                    {n === r.end ? <Trophy /> : <Swords />}
                    {n === r.end ? r.level + ' 模考' : '周测'}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div className="map-foot">
        <div className="region-tag">
          <button
            className="side-link"
            onClick={onSide}
            aria-label={r.zone + '支线'}
            title={r.zone + '支线'}
          >
            {p.awards['side:' + ix] ? <Check /> : <Flag />}
            <b>
              <span className="side-name">{r.zone}</span>支线
            </b>
          </button>
          <span className="region-count">
            {completedHere} / {r.end - r.start + 1} 课
          </span>
        </div>
        <div className="map-range">
          <button aria-label="上一段路线" disabled={range[0] === 1} onClick={() => choose(range[0] - 1)}>
            <ChevronLeft />
          </button>
          <span>
            <span className="range-prefix">第 </span>
            {String(range[0]).padStart(2, '0')} – {String(range.at(-1)).padStart(2, '0')}
            <span className="range-prefix"> 课</span>
          </span>
          <button
            aria-label="下一段路线"
            disabled={range.at(-1) === 100}
            onClick={() => choose(range.at(-1)! + 1)}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="map-controls">
          <div className="zoom-tools">
            <button
              title="放大地图"
              aria-label="放大地图"
              disabled={zoom === 2.5}
              onClick={() => onZoom(zoom + 0.5)}
            >
              <Plus />
            </button>
            <button
              title="缩小地图"
              aria-label="缩小地图"
              disabled={zoom === 1}
              onClick={() => onZoom(zoom - 0.5)}
            >
              <Minus />
            </button>
            <button title="适应窗口" aria-label="适应窗口" onClick={() => onZoom(1)}>
              <Focus />
            </button>
          </div>
          <button
            className="locate"
            title="回到学习位置"
            aria-label="定位"
            onClick={() => {
              choose(p.day)
              onZoom(1)
            }}
          >
            <Crosshair />
          </button>
        </div>
      </div>
    </div>
  )
}
function DayPicker({
  day,
  choose,
  close,
}: {
  day: number
  choose: (n: number) => void
  close: () => void
}) {
  const { p, go } = useApp()
  const [r, setRoute] = useState(region(day))
  const [term, setTerm] = useState('')
  return (
    <Modal title="百日课程目录" onClose={close} wide>
      <div className="stack jump">
        <input
          value={term}
          placeholder="输入课号、地名、主题或语法"
          maxLength={80}
          aria-label="查找课程"
          onChange={(e) => setTerm(e.target.value)}
        />
        <div className="segments">
          {routes.map((zone) => (
            <button
              key={zone.level}
              aria-pressed={r === zone && !term}
              onClick={() => {
                setTerm('')
                setRoute(zone)
              }}
            >
              {zone.level}
            </button>
          ))}
        </div>
        <div className="jump-grid">
          {lessons
            .filter((d) =>
              !term
                ? region(d.day) === r
                : Number(term.replace(/day|[第课\s]/gi, '')) === d.day ||
                  [d.title, d.grammar.name, region(d.day).zone, d.goal].some((t) =>
                    t.includes(term.trim().replaceAll('東', '东').replaceAll('関', '关')),
                  ),
            )
            .map((d) => (
              <button
                key={d.day}
                className={cx('jump-row', d.day === day && 'here')}
                onClick={() => {
                  choose(d.day)
                  close()
                }}
              >
                <span>
                  {dayLabel(d.day)} {dayDone(p, d.day) ? ' ✓' : ''}
                </span>
                <strong>{d.title}</strong>
              </button>
            ))}
        </div>
        <p className="no-jump muted">没找到这课。试试输入“95”或“東京”。</p>
        <button className="link" onClick={() => go('exam')}>
          查看周测与模拟考 <ArrowRight />
        </button>
      </div>
    </Modal>
  )
}
function Ticket({ day }: { day: number }) {
  const { p, go, open } = useApp()
  useEffect(() => () => stop(), [day])
  const d = useLesson(day),
    r = region(day),
    ix = routes.indexOf(r)
  const progress = p.steps[day] || [],
    done = dayDone(p, day)
  const first = stepNames.findIndex((t) => !progress.includes(t))
  const boss = day % 7 === 0,
    exam = day === r.end
  return (
    <article className="paper ticket">
      <div className="ticket-head">
        <span className="ticket-ordinal">
          <TrainFront /> {dayLabel(day)}
        </span>
        <span className="ticket-level">
          {r.zone}　{r.level}
        </span>
        <button
          className="ticket-stamp"
          aria-label="御朱印"
          aria-description={'查看' + r.zone + '和其他地区的印章'}
          title="查看御朱印"
          onClick={() => open('成就')}
        >
          <Stamp index={ix} />
        </button>
      </div>
      <div className="ticket-body">
        <h2>{d.title}</h2>
        <p className="ticket-goal">
          <TeachingText day={d.day} text={d.goal} />
        </p>
        <div className="ticket-line" key={d.day}>
          <AudioButton label="听本课第一句" icon text={d.listen[0].jp} />
          <div>
            <p lang="ja">
              <Japanese day={day} text={d.listen[0].jp} show={r.level === 'N5' ? true : p.furigana} />
            </p>
            <p>{d.listen[0].zh}</p>
          </div>
        </div>
      </div>
      <div className="ticket-stats">
        <span>
          <BookOpen />
          {d.words.length} 个词
        </span>
        <span>
          <Clock3 />约 {[20, 25, 30, 40, 50][ix]} 分钟
        </span>
        <span>
          <Star />
          {done ? '已学完' : '经验 +60'}
        </span>
      </div>
      <div className="perforation" />
      <div className="ticket-actions">
        {first >= 0 && progress.length > 0 && (
          <div className="row split small muted">
            <span>继续 · {stepNames[first]}</span>
            <span>{stepNames.filter((t) => progress.includes(t)).length} / 6</span>
          </div>
        )}
        <button
          className="btn primary start-lesson"
          onClick={() => go(dayPath(day, done ? 0 : Math.max(first, 0)))}
        >
          {done ? '重温本课' : progress.length ? '继续学习' : '开始学习'}
          <ArrowRight />
        </button>
        {boss && (
          <button className="link" onClick={() => go('exam/boss' + day)}>
            <Swords />
            参加周测
            <ChevronRight />
          </button>
        )}
        {exam && (
          <button className="link" onClick={() => go('exam/' + r.level)}>
            <Trophy />
            {r.level} 阶段模拟考
            <ChevronRight />
          </button>
        )}
      </div>
    </article>
  )
}
function Today() {
  const { p, go } = useApp()
  const events = p.log.filter((e) => dateKey(e.at) === dateKey())
  const review = due(p)
  const tasks = [
    {
      label: '学完一小节',
      done: events.some((e) => e.kind === '练习' && e.good),
      to: dayPath(
        p.day,
        Math.max(
          0,
          stepNames.findIndex((name) => !p.steps[p.day]?.includes(name)),
        ),
      ),
      desc: '日课',
    },
    {
      label: '听写一句日语',
      done: events.some((e) => e.skill === '听力' && e.good),
      to: dayPath(p.day, 1),
      desc: '听力',
    },
    {
      label: review.length ? '复习到期的卡片' : '复习一张卡片',
      done: events.some((e) => e.kind === '温习'),
      to: 'review',
      desc: '温习',
    },
  ]
  return (
    <section className="paper daily">
      <div className="row split">
        <h3 className="row">今日练习</h3>
        <span className="muted small">{tasks.filter((t) => t.done).length} / 3</span>
      </div>
      {tasks.map(({ label, done, to, desc }) => (
        <button key={desc} className={cx('quest', done && 'achieved')} onClick={() => go(to)}>
          <span>{done ? <Check /> : <Circle />}</span>
          <b>{label}</b>
          <ChevronRight />
        </button>
      ))}
    </section>
  )
}
export function MapPage({ day }: { day?: number }) {
  const { p, go, draft } = useApp()
  const newHere =
    !p.drafts['orientation'] &&
    !p.log.length &&
    !Object.keys(p.steps).length &&
    !Object.keys(p.kanaLog).length &&
    p.day === 1
  function start(next: string) {
    draft('orientation', 'seen')
    go(next)
  }
  const [selected, select] = useState(day || p.day)
  function setDay(n: number) {
    select(n)
    history.replaceState(null, '', '#map/' + n)
  }
  const [picker, setPicker] = useState(false)
  const [quest, setQuest] = useState(false)
  const r = region(selected)
  const clears = completed(p)
  const here = clears.filter((d) => region(d) === r)
  useEffect(() => {
    select(day || p.day)
  }, [day, p.day])
  return (
    <div className="journey">
      <div className="journey-head">
        <div className="journey-title">
          <div className="row">
            <h1>百日巡礼</h1>
          </div>
          <div className="travel-progress">
            <progress aria-label="百日进度" value={clears.length} max={100} />
            <b>
              {clears.length}
              <small> / 100 课</small>
            </b>
          </div>
        </div>
        {newHere && (
          <nav className="first-stop" aria-label="选择起点">
            <button onClick={() => start('kana')}>
              <span lang="ja">あ</span>零基础，先学五十音
            </button>
            <button onClick={() => start(dayPath(selected))}>
              <BookOpen />
              有基础，直接上课
            </button>
          </nav>
        )}
        <button className="btn secondary chapter-picker" onClick={() => setPicker(true)}>
          <List />
          课程目录
        </button>
      </div>
      <div className="journey-grid">
        <section className="paper map-paper" aria-label="日本百日学习地图">
          <div className="route-tabs">
            {routes.map((route, i) => (
              <button
                key={route.level}
                aria-pressed={r === route}
                onClick={() => setDay(region(p.day) === route ? p.day : route.start)}
              >
                <SymbolOf index={i} />
                <span>
                  {route.zone}
                  <small>{route.level}</small>
                </span>
              </button>
            ))}
          </div>
          <Scene
            day={selected}
            choose={setDay}
            onSide={() => setQuest(true)}
            completedHere={here.length}
          />
        </section>
        <aside className="trip-side">
          <Loading key={selected} label="正在打开本课…">
            <Ticket day={selected} />
          </Loading>
          <Today />
        </aside>
      </div>
      <div className="journey-notes">
        <p className="muted small">
          百日主线是系统语法与精读实战骨架，按 N5 到 N1 编排。备考还需补充词汇、汉字和听力。
        </p>
        <Downloads day={selected} compact />
      </div>
      {quest && <Errand zone={r} photo={art[routes.indexOf(r)]} close={() => setQuest(false)} />}
      {picker && <DayPicker day={selected} choose={setDay} close={() => setPicker(false)} />}
    </div>
  )
}
