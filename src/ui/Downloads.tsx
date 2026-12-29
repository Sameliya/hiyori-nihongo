import { useEffect, useRef, useState } from 'react'
import { Check, Download, Pause } from 'lucide-react'
import { catalog, manifest, saveResources, cached } from '../lib/resources'
import { chapters } from '../story/chapters'
import { region, routes } from '../lib/course'
import { fullPapers, formName } from '../lib/editions'
import { useApp } from '../lib/app'
import './downloads.css'
import { hasBundledCourse } from '../native/runtime'
const size = (n: number) => (n < 100000 ? Math.ceil(n / 1000) + ' KB' : (n / 1000000).toFixed(1) + ' MB')
const routeNames = routes.map((r) =>
  chapters
    .filter((c) => c.start <= r.end && c.end >= r.start)
    .map((c) => c.place.split('·').at(-1))
    .join('、'),
)
export function Downloads({
  day,
  compact = false,
  bag = false,
  paper,
  extra,
}: {
  day: number
  compact?: boolean
  bag?: boolean
  paper?: string
  extra?: { file: { path: string; bytes: number }; action: string; done: string }
}) {
  const { ready } = useApp()
  const area = routes.indexOf(region(day))
  const [index, choose] = useState(String(area))
  const options = [
    ...routes.flatMap((r, j) => [
      {
        id: 'journey-' + j,
        file: catalog.voice.regions[j].journey,
        title: r.level + ' · 第 ' + r.start + '–' + r.end + ' 课 · 主线',
        description:
          routeNames[j] + '。含课文、范读、地图、委托和来信。值班录音、词袋和活字请选含加练的版本。',
        action: '下载' + r.zone + '主线',
        saved: r.zone + '主线已存好',
      },
      {
        id: String(j),
        file: catalog.voice.regions[j],
        title: r.level + ' · 第 ' + r.start + '–' + r.end + ' 课 · 主线与加练',
        description:
          routeNames[j] +
          '。含主线、值班录音、周测、小邮局、活字房' +
          (r.end >= 61 ? '、沿途小报' : '') +
          (r.level === 'N1' ? '、短卷' : '') +
          '和配套录音。整卷可单独保存。',
        action: '下载' + r.zone + '课件与音频',
        saved: r.zone + '音频已存好',
      },
    ]),
    ...fullPapers.map((id, j) => ({
      id: String(10 + j),
      file: catalog.voice.full[j],
      title: formName(id) + ' · 试题、逐题音频和连续听解',
      description: '含试音、全部试题、自由练习、限时听解和考后练习。',
      action: '离线保存 ' + formName(id),
      saved: formName(id) + '已存好',
    })),
    {
      id: '-2',
      file: catalog.printable,
      title: '全部文字课件与词典，不含音频',
      description: '含所有文章、注音、词典、语法、地图与试题。音频会在第一次播放时保存。',
      action: '下载文字课件',
      saved: '文字课件已存好',
    },
    {
      id: '-1',
      file: { path: catalog.all, bytes: catalog.bundleSize },
      title: '全部课程、词典、专项练习与模考',
      description: '含五十音、完整词典和整卷听力。建议先确认本机有足够空间。',
      action: '下载全部课件',
      saved: '全部课件已存好',
    },
  ]
  const selected = !compact
    ? index
    : paper
      ? String(10 + fullPapers.findIndex((id) => id === paper))
      : 'journey-' + area
  const option = options.find((o) => o.id === selected) ?? options[0]
  const file = extra?.file ?? (bag ? catalog.voice.mailbags[day - 1].download : option.file)
  const completedLabel = extra ? extra.done : bag ? '词袋已存好' : option.saved
  const action = extra ? extra.action : bag ? '保存本袋和录音' : option.action
  const { path, bytes } = file
  const [saved, set] = useState(0)
  const [status, tell] = useState('')
  const [total, count] = useState(bytes)
  const [running, busy] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => {
    if (hasBundledCourse()) return
    let live = true
    busy(false)
    set(0)
    tell('')
    count(bytes)
    // Do not fetch the download manifest during startup.
    void cached(path)
      .then(async (prior) => {
        if (!prior || !live) return
        const files = (await prior.json()) as [string, number][]
        let filled = 0
        const seen = new Set<string>()
        for (const name of await caches.keys()) {
          if (!name.startsWith('hiyori-runtime:' + new URL('./', document.baseURI).href + ':')) continue
          const cache = await caches.open(name)
          for (const req of await cache.keys()) seen.add(req.url)
        }
        for (const [name, bytes] of files)
          if (seen.has(new URL(name, document.baseURI).href)) filled += bytes
        if (live && !active.current) {
          set(filled)
          count(files.reduce((n, [, b]) => n + b, 0))
        }
      })
      .catch(() => {})
    return () => {
      live = false
      active.current?.abort()
      active.current = null
    }
  }, [path, bytes])
  async function begin() {
    if (active.current) {
      active.current.abort()
      tell('已暂停，下次会接着下载。')
      return
    }
    if (!('caches' in window)) {
      tell('浏览器不允许保存课件。请退出无痕模式，或使用本地版。')
      return
    }
    const ac = (active.current = new AbortController())
    busy(true)
    tell('')
    set(0)
    try {
      const files = await manifest(file, ac.signal)
      const target = files.reduce((n, [, b]) => n + b, 0)
      if (ac.signal.aborted) {
        if (active.current === ac) tell('已暂停，下次会接着下载。')
        return
      }
      count(target)
      await saveResources(files, ac.signal, (amount) => {
        if (!ac.signal.aborted) set(amount)
      })
      if (active.current === ac)
        tell(ready ? '已存好，断网也能学。' : '文件已保存。首次断网前请保持本页打开，等离线入口就绪。')
    } catch (err) {
      if (active.current !== ac) return
      const message = ac.signal.aborted
        ? '已暂停，下次会接着下载。'
        : err instanceof DOMException && err.name === 'QuotaExceededError'
          ? '空间不足。请腾出一些空间后继续。'
          : '下载中断。检查网络后可继续，已下载的会保留。'
      ac.abort()
      tell(message)
    } finally {
      if (active.current === ac) {
        active.current = null
        busy(false)
      }
    }
  }
  const done = total > 0 && saved === total && !running
  if (hasBundledCourse()) return compact ? null : <p>离线课件已随应用安装。</p>
  return (
    <div className={'downloads' + (compact ? ' compact' : '')}>
      {!compact && (
        <>
          <h3>离线学习</h3>
          <p>浏览过的课程和播放过的范读会留在这台设备上。出发前可以按地区下载，或一次存好所有课件。</p>
          <label>
            下载范围
            <select
              aria-label="下载范围"
              disabled={running}
              value={index}
              onChange={(e) => choose(e.target.value)}
            >
              {options.map((o) => (
                <option value={o.id} key={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
          </label>
          <p className="small muted">{option.description}</p>
        </>
      )}
      <div className="download-line">
        <button
          type="button"
          className={compact ? 'link' : 'btn secondary'}
          disabled={done}
          onClick={() => void begin()}
        >
          {running ? <Pause /> : done ? <Check /> : <Download />}
          {running ? '暂停下载' : done ? completedLabel : action}
        </button>
        <span className="small muted">
          {total ? (running || (!done && saved > 0) ? size(saved) + ' / ' : '') + size(total) : '计算中'}
        </span>
      </div>
      {compact && !paper && !bag && !extra && (
        <small className="muted">
          第 {routes[area].start}–{routes[area].end} 课 · {routeNames[area]}
        </small>
      )}
      {running && <progress aria-label="下载进度" max={total || 1} value={saved} />}
      {status && (
        <p className="small" role="status">
          {status}
        </p>
      )}
    </div>
  )
}
