import { journalDay } from '../adventure/route'
import { Downloads } from '../ui/Downloads'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import {
  ArrowRight,
  Award,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Flag,
  Focus,
  TrainFront,
  Minus,
  Plus,
  Swords,
  Trophy,
} from 'lucide-react'
import { routes, region, type Region } from '../lib/course'
import { useLesson } from '../lib/resources'
import { examName } from '../lib/exam'
import { needsOnboarding, stationProgress, stationTotals } from '../station/progress'
import { chapterLabel, stationLabel, stationTitle } from '../station/terminology'
import { RouteMarks, routeBadge, routeDescription } from '../station/RouteMarks'
import { StationSteps } from '../station/Steps'
import { Picture, Loading } from '../ui/Loading'
import { Japanese, TeachingText } from '../ui/Japanese'
import { cx, dayPath, useApp } from '../lib/app'
import { SymbolOf, Stamp } from '../ui/Emblem'
import { completed, dayDone, stepNames } from '../lib/profile'
import { MapTabs, useMapFocus } from '../story/MapTabs'
import { chapterFor, letterPath } from '../story/chapters'
import { postState } from '../story/post'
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
  const stations = range.map((n) => stationProgress(p, n))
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
                  stations[i].cleared && (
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
              state = stations[i]
            const special = n % 7 === 0 || n === r.end
            return (
              <div
                key={n}
                className={cx(
                  'pin-wrap',
                  active && 'active-pin',
                  special && 'special-pin',
                  state.cleared && 'complete-pin',
                  state.skipped && 'skipped-pin',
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
                  aria-label={stationLabel(n) + ' ' + stationTitle(n)}
                  title={stationLabel(n) + ' ' + stationTitle(n) + '（' + routeDescription(state) + '）'}
                  aria-description={
                    routeDescription(state) +
                    '。' +
                    (active ? '再点一次，' + state.nextLabel : '查看本站')
                  }
                  onClick={() => (active ? go(state.nextPath) : choose(n))}
                >
                  {String(n).padStart(2, '0')}
                  {state.mastered ? <Award aria-hidden /> : state.cleared && <Check aria-hidden />}
                </button>
                {special && (
                  <button
                    className="boss-tag"
                    title={examName(n === r.end ? r.level : 'boss' + n)}
                    onClick={() => go('exam/' + (n === r.end ? r.level : 'boss' + n))}
                  >
                    {n === r.end ? <Trophy /> : <Swords />}
                    {n === r.end ? '模拟考' : '周测'}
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
            {completedHere}/{r.end - r.start + 1} 站
          </span>
        </div>
        <div className="map-range">
          <button aria-label="上一段路线" disabled={range[0] === 1} onClick={() => choose(range[0] - 1)}>
            <ChevronLeft />
          </button>
          <span>
            <span className="range-prefix">第 </span>
            {String(range[0]).padStart(2, '0')}–{String(range.at(-1)).padStart(2, '0')}
            <span className="range-prefix"> 站</span>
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
              choose(journalDay(p))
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
function Ticket({ day }: { day: number }) {
  const { p, go, open } = useApp()
  useEffect(() => () => stop(), [day])
  const d = useLesson(day),
    r = region(day),
    ix = routes.indexOf(r)
  const state = stationProgress(p, day)
  const badge = routeBadge(state)
  const progress = p.steps[day] ?? []
  const first = stepNames.findIndex((t) => !progress.includes(t))
  const resumeAt = Math.max(first, 0)
  const core = d.station?.words.length ?? Math.min(d.words.length, 6)
  const boss = day % 7 === 0,
    exam = day === r.end
  return (
    <article className="paper ticket" data-day={day}>
      <div className="ticket-head">
        <span className="ticket-ordinal">
          <TrainFront /> {stationLabel(day)}
        </span>
        <span className="ticket-level">
          {r.zone}线 {r.level}
        </span>
        <button
          className="ticket-stamp"
          aria-label="加练御朱印"
          aria-description={(dayDone(p, day) ? '已获得本站的加练御朱印。' : '') + '查看各地印章'}
          title="查看加练御朱印"
          onClick={() => open('成就')}
        >
          <Stamp index={ix} />
        </button>
      </div>
      <div className="ticket-body">
        <h2>{stationTitle(day)}</h2>
        <p className="ticket-goal">
          <TeachingText day={d.day} text={d.goal} />
        </p>
        <div className="ticket-line" key={d.day}>
          <AudioButton label="听第一句" icon text={d.listen[0].jp} />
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
          {core} 个词
        </span>
        <span lang="ja">{d.grammar.name}</span>
        {badge && <b className={state.skipped ? 'muted' : 'good'}>{badge}</b>}
      </div>
      <div className="perforation" />
      <div className="ticket-actions">
        <StationSteps day={day} />
        <button className="btn primary start-lesson" onClick={() => go(state.nextPath)}>
          {state.nextLabel}
          <ArrowRight />
        </button>
        {!state.needsKana && progress.length > 0 && (
          <button className="link ticket-resume" onClick={() => go(dayPath(day, resumeAt))}>
            <BookOpen />
            {first < 0
              ? '重温本站'
              : first === 0
                ? '回到词句'
                : '继续加练（' + ['词句', '听写', '跟读', '阅读', '写作', '小测'][first] + '）'}
            <ChevronRight />
          </button>
        )}
        {boss && (
          <button className="link" onClick={() => go('exam/boss' + day)}>
            <Swords />
            开始周测
            <ChevronRight />
          </button>
        )}
        {exam && (
          <button className="link" onClick={() => go('exam/' + r.level)}>
            <Trophy />
            {examName(r.level)}
            <ChevronRight />
          </button>
        )}
      </div>
    </article>
  )
}
function ChapterStops({ day }: { day: number }) {
  const { p, go } = useApp()
  const chapter = chapterFor(day)
  const sent = postState(p, chapter).sent
  return (
    <section className="paper map-chapter">
      <div className="map-chapter-title">
        <h2>{chapterLabel(day)}</h2>
        <button className="link" onClick={() => go(letterPath(day))}>
          {sent ? '重读来信' : chapter.end === 100 ? '未寄的信' : '拆开来信'} <ChevronRight />
        </button>
      </div>
      <div className="map-chapter-days">
        {Array.from({ length: chapter.end - chapter.start + 1 }, (_, i) => chapter.start + i).map((n) => {
          const state = stationProgress(p, n)
          return (
            <button
              key={n}
              data-day={n}
              data-learned={state.learned}
              aria-current={n === day ? 'location' : undefined}
              aria-description={state.nextLabel}
              onClick={() => go(state.nextPath)}
            >
              <span className="chapter-index">{stationLabel(n)}</span>
              <span className="chapter-topic">
                <span>{stationTitle(n)}</span>
                <RouteMarks state={state} />
              </span>
              <ChevronRight />
            </button>
          )
        })}
      </div>
    </section>
  )
}
export function MapPage({ day }: { day?: number }) {
  const { p, go } = useApp()
  const newHere = needsOnboarding(p)
  const { day: selected, choose: setDay, preferred } = useMapFocus('map', day)
  const [quest, setQuest] = useState(false)
  const r = region(selected)
  const summary = stationTotals(p)
  const here = summary.levels.find((level) => level.level === r.level)!
  const courseStamps = completed(p).length
  return (
    <main className="journey">
      <MapTabs view="map" day={selected} choose={setDay} />
      <div className="journey-grid">
        <section className="paper map-paper" aria-label="日本百站学习地图">
          <div className="route-tabs">
            {routes.map((route, i) => (
              <button
                key={route.level}
                aria-pressed={r === route}
                onClick={() => setDay(preferred((n) => region(n) === route, route.start))}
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
            completedHere={here.cleared}
          />
        </section>
        <aside className="trip-side">
          <Loading key={selected} label="正在打开本站">
            <Ticket day={selected} />
          </Loading>
          <ChapterStops day={selected} />
          {newHere && (
            <button className="link map-onboarding" onClick={() => go('journal/1')}>
              <BookOpen /> 选择起点 <ChevronRight />
            </button>
          )}
        </aside>
      </div>
      <div className="journey-notes">
        <p className="muted small">
          {r.zone}线 {r.level}　已通关 {here.cleared}/{here.total} 站
          {here.skipped > 0 && '，跳过 ' + here.skipped + ' 站'}
          <br />
          <span className="course-count" data-count={courseStamps}>
            加练御朱印 {courseStamps}/100
          </span>
          ，已掌握 {summary.mastered} 站
        </p>
        <Downloads day={selected} compact />
      </div>
      {quest && <Errand zone={r} photo={art[routes.indexOf(r)]} close={() => setQuest(false)} />}
    </main>
  )
}
