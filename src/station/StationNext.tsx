import { ArrowRight, ChevronRight, NotebookPen } from 'lucide-react'
import { currentStop } from '../adventure/route'
import { dayPath, useApp } from '../lib/app'
import { handoffStatus, SeasonFork } from '../regional'
import { chapterFor, letterPath } from '../story/chapters'
import { postState } from '../story/post'
import { stationLabel, stationTitle } from './terminology'
import { stationProgress } from './progress'
import './steps.css'

// The three stages settle a station. A chapter delivery or letter can still
// be waiting, and neither is allowed to erase the other when coming back.
export function StationNext({ day, compact = false }: { day: number; compact?: boolean }) {
  const { p, go, confirm } = useApp()
  const progress = stationProgress(p, day)
  if (!progress.cleared) return null
  const chapter = chapterFor(day)
  const atEnd = chapter.end === day
  const posted = postState(p, chapter).sent
  const handoff = handoffStatus(p, chapter.end)
  const next = day < 100 ? 'journal/' + (day + 1) : 'keepsakes/100'
  const action = day < 100 ? '下一站 ' + stationTitle(day + 1) : '翻看整本手帐'
  async function continueRoute() {
    if (day === 100) {
      go(next)
      return
    }
    let applied = false
    const hash = location.hash
    const ok = await confirm((draft) => {
      if (draft.created !== p.created || !stationProgress(draft, day).cleared) return
      draft.day = day + 1
      delete draft.drafts[currentStop]
      applied = true
    })
    if (ok && applied && location.hash === hash) go(next)
  }
  const reply = atEnd && !posted
  const work = atEnd && !handoff.completed
  const reinforcement =
    ([1, 2, 3, 4, 5] as const).find(
      (i) => !p.steps[day]?.includes(['', '听力', '口语', '精读', '写作', '小测'][i]),
    ) ?? 1
  return (
    <div className="station-next" data-day={day}>
      {work && (
        <button className="btn primary journal-handoff" onClick={() => go(handoff.route)}>
          {handoff.underway ? '继续交接 ' + (handoff.stage + 1) + '/3' : handoff.title}
          <ArrowRight />
        </button>
      )}
      {reply && (
        <button className={'btn ' + (work ? 'secondary' : 'primary')} onClick={() => go(letterPath(day))}>
          {day === 100 ? '去迎新' : '回一封信'}
          <ArrowRight />
        </button>
      )}
      <SeasonFork day={day}>
        <button
          className={(reply || work ? 'link' : 'btn primary') + ' journal-onward'}
          onClick={() => void continueRoute()}
        >
          {day < 100 && <span className="visually-hidden">{stationLabel(day + 1)} </span>}
          {action}
          <ArrowRight />
        </button>
      </SeasonFork>
      {!compact && (
        <button className="link" onClick={() => go(dayPath(day, reinforcement))}>
          <NotebookPen />
          加练听说读写
          <ChevronRight />
        </button>
      )}
    </div>
  )
}
