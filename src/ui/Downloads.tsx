import { useEffect, useRef, useState } from 'react'
import { Check, Download, Pause } from 'lucide-react'
import { downloadInfo, manifest, saveResources, cached } from '../lib/resources'
import { region, routes } from '../lib/course'
import { useApp } from '../lib/app'
import './downloads.css'
const size = (n: number) => (n / 1000000).toFixed(1) + ' MB'
export function Downloads({ day, compact = false }: { day: number; compact?: boolean }) {
  const { ready } = useApp()
  const current = routes.indexOf(region(day))
  const [index, choose] = useState(current)
  const i = compact ? current : index
  const [saved, set] = useState(0)
  const [status, tell] = useState('')
  const [total, count] = useState(downloadInfo(i).bytes)
  const [running, busy] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => {
    let live = true
    busy(false)
    set(0)
    tell('')
    count(downloadInfo(i).bytes)
    // Do not fetch the download manifest during startup.
    const path = downloadInfo(i).path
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
  }, [i])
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
      const files = await manifest(i, ac.signal)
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
              value={i}
              onChange={(e) => choose(+e.target.value)}
            >
              {routes.map((r, j) => (
                <option value={j} key={r.level}>
                  {r.zone} · {r.level} 课文、地图与范读
                </option>
              ))}
              <option value={-2}>全部文字课件与词典，不含音频</option>
              <option value={-1}>全部课程、词典、专项练习与模考</option>
            </select>
          </label>
          <p className="small muted">
            {i === -2
              ? '含所有文章、注音、词典、语法、地图与试题。音频会在第一次播放时保存。'
              : i === -1
                ? '含五十音、完整词典和整卷听力。建议先确认本机有足够空间。'
                : '包含这个地区的课文、注音、地图和课堂范读。完整词典、模考及专项训练请选全部下载。'}
          </p>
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
          {running
            ? '暂停下载'
            : done
              ? i === -2
                ? '文字课件已存好'
                : i === -1
                  ? '全部课件已存好'
                  : routes[i].zone + '音频已存好'
              : i === -2
                ? '下载文字课件'
                : i === -1
                  ? '下载全部课件'
                  : compact
                    ? '缓存当前地区音频'
                    : '下载' + routes[i].zone + '课件与音频'}
        </button>
        <span className="small muted">
          {compact ? routes[i].zone + ' · ' : ''}
          {total ? (running || (!done && saved > 0) ? size(saved) + ' / ' : '') + size(total) : '计算中'}
        </span>
      </div>
      {running && <progress aria-label="下载进度" max={total || 1} value={saved} />}
      {status && (
        <p className="small" role="status">
          {status}
        </p>
      )}
    </div>
  )
}
