import { readRecord } from '../lib/domains'
import { hasBundledCourse } from '../native/runtime'
import { useEffect, useState } from 'react'
import { AppContext, useApp } from '../lib/app'
import { catalog, cached, resource, retryFailed, useMailbag } from '../lib/resources'
import { stop } from '../lib/voice'
import { ReturnVisit } from '../adventure/ReturnVisit'
import { newSeed } from '../adventure/session'
import { Duty } from '../duty/Duty'
import { PostOffice } from '../postoffice/PostOffice'
import { finished, officeKey, readOffice } from '../postoffice/game'
import { Press } from '../press/Press'
import { Typecase } from '../typecase/Typecase'
import { listeningPaper } from '../ui/ReviewListening'
import { Loading } from '../ui/Loading'
import { Flashcard } from './Flashcard'
import { openParcel, type TodayRow } from './plan'
import type { Ticket } from './schema'
import { KnowledgeDrill, knowledgeResource, type ReviewResult } from '../knowledge/Drill'

function resourceOf({ task, card, item }: TodayRow, p: ReturnType<typeof useApp>['p']) {
  const mistakes = p.mistakes
  switch (task.kind) {
    case 'knowledge':
      return item ? knowledgeResource(p.knowledge?.nodes[item.id]) : ''
    case 'press':
      return catalog.press.find((issue) => issue.day === task.day)?.path
    case 'checkpoint':
    case 'recall':
      return catalog.directory[task.day - 1]?.path
    case 'office':
      return catalog.voice.mailbags[task.day - 1]?.path
    case 'duty':
      return catalog.voice.duties.find((d) => d.id === task.id)?.path
    case 'typecase':
      return catalog.cabinets[task.day - 1]?.path
    case 'cards': {
      const id = card?.kind === '错题' && listeningPaper(mistakes[card.id.slice(4)])
      return id ? catalog.tests[id]?.path : ''
    }
  }
}

// Query local availability only. Transfer checks use the same cached lesson
// as the station they came from. Never fetch an unopened paper to count tasks.
export function useLocalRows(rows: TodayRow[], resume?: TodayRow) {
  const { p } = useApp()
  const [network, update] = useState<'online' | 'offline' | 'reconnecting' | 'retry'>(
    navigator.onLine ? 'online' : 'offline',
  )
  const online = network === 'online'
  const [lookup, save] = useState<{ key: string; paths: string[] }>()
  const files = rows.map((r) => (r.status !== 'ready' || hasBundledCourse() ? '' : resourceOf(r, p)))
  const key = JSON.stringify([...new Set(files.filter(Boolean))])
  useEffect(() => {
    const check = () => update(navigator.onLine ? 'reconnecting' : 'offline')
    window.addEventListener('online', check)
    window.addEventListener('offline', check)
    return () => {
      window.removeEventListener('online', check)
      window.removeEventListener('offline', check)
    }
  }, [])
  useEffect(() => {
    if (online) {
      save(undefined)
      return
    }
    let live = true
    const wanted: string[] = JSON.parse(key)
    void Promise.all(
      wanted.map(async (path) => ((await cached(path).catch(() => null)) ? path : '')),
    ).then((paths) => {
      if (live) save({ key, paths })
    })
    return () => {
      live = false
    }
  }, [key, online])
  // 'online' may reach the document before service-worker fetches work.
  // Read only the resumed task here. A 503 must not poison the shared
  // Suspense promise cache. A continued outage leaves the work untouched.
  const resumePath = resume && resourceOf(resume, p)
  useEffect(() => {
    if (network !== 'reconnecting') return
    if (!resumePath) {
      update('online')
      return
    }
    const request = new AbortController()
    let timer: number | undefined
    async function probe(path: string, n: number) {
      try {
        await (await resource(path, request.signal)).arrayBuffer()
        if (request.signal.aborted) return
        retryFailed()
        update('online')
      } catch {
        if (request.signal.aborted) return
        if (!navigator.onLine) update('offline')
        else if (n < 2) timer = window.setTimeout(() => void probe(path, n + 1), 150 * 3 ** n)
        else update('retry')
      }
    }
    void probe(resumePath, 0)
    return () => {
      request.abort()
      window.clearTimeout(timer)
    }
  }, [network, resumePath])
  const checking = network === 'reconnecting' || (!online && key !== '[]' && lookup?.key !== key)
  const available = rows.filter(
    (r, i) =>
      r.status === 'ready' &&
      files[i] !== undefined &&
      (online || !files[i] || lookup?.paths.includes(files[i]!)),
  )
  return {
    online,
    checking,
    available,
    retry: network === 'retry' ? () => update('reconnecting') : undefined,
  }
}

// A parcel entered from Today's round always starts its *return* pass.
// Do not show the ordinary office's new-word selection before cold recall.
function Parcel({ task }: { task: Extract<Ticket, { kind: 'office' }> }) {
  const { p, confirm, locked } = useApp()
  const bag = useMailbag(task.day)
  const raw = readRecord(p, officeKey(task.day))
  const round = readOffice(raw, bag)?.round
  const open = round?.mode === 'return' && !finished(round)
  const [failed, fail] = useState(false)
  useEffect(() => {
    if (open || locked) return
    let live = true
    let changed = false
    void confirm((s) => {
      changed = openParcel(s, bag, task, newSeed(), Date.now())
    }).then((saved) => {
      if (live) fail(!saved || !changed)
    })
    return () => {
      live = false
    }
  }, [raw, open, bag, locked])
  if (open) return <PostOffice source={task.day} />
  return (
    <p role="status" className="today-note">
      {failed || locked ? '暂时无法打开词袋，进度已保留。' : '正在打开词袋…'}
    </p>
  )
}

export function Work({ row, onResult }: { row: TodayRow; onResult: (result: ReviewResult) => void }) {
  const app = useApp()
  const { task, card, item } = row
  const key = task.kind + ':' + (card?.id ?? item?.id ?? '')
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    return stop
  }, [key])
  // The single-stop visit normally hands control back to the photo album.
  // Here its return address is this short queue. Preserve all other links.
  const context =
    task.kind === 'recall'
      ? {
          ...app,
          go: (to: string) => {
            if (to === 'photos/' + task.day) stop()
            else app.go(to)
          },
        }
      : app
  return (
    <div className="today-work">
      <AppContext.Provider value={context}>
        <Loading key={key} route="today">
          {task.kind === 'knowledge' && item && <KnowledgeDrill item={item} onResult={onResult} />}
          {task.kind === 'recall' && <ReturnVisit source={task.day} photo />}
          {task.kind === 'duty' && <Duty id={task.id} />}
          {task.kind === 'office' && <Parcel task={task} />}
          {task.kind === 'typecase' && <Typecase source={task.day} index={task.index} />}
          {task.kind === 'press' && <Press source={task.day} replies />}
          {task.kind === 'cards' && card && <Flashcard key={card.id} card={card} pack={task} />}
        </Loading>
      </AppContext.Provider>
    </div>
  )
}
