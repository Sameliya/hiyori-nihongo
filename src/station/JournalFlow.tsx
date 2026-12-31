import { useState, useRef } from 'react'
import { ArrowRight, ChevronRight, Ticket, MapPin, Check, Stamp } from 'lucide-react'
import { cx, useApp } from '../lib/app'
import { type Course } from '../lib/course'
import { type Profile } from '../lib/profile'
import { readRecord } from '../lib/domains'
import { guideKey, locate, readGuide } from '../departure/guide'
import { checkpointPath } from '../checkpoint/engine'
import { KanaTrail } from '../starter'
import { needsOnboarding, stationProgress, selectStart } from './progress'
import { stationLabel, taskLabel, stationPlace } from './terminology'
import { StationNext } from './StationNext'
import { handoffStatus, SeasonFork } from '../regional'
import { chapterFor, letterPath } from '../story/chapters'
import { postState } from '../story/post'
import { EditionLink } from '../edition'

function useStart() {
  const { p, go, confirm, locked } = useApp()
  const [failed, warn] = useState('')
  const [busy, busyState] = useState(false)
  const pending = useRef(false)
  async function enter(choice: 'zero' | 'known' | 'guide') {
    if (locked || pending.current) return
    const here = location.hash
    pending.current = true
    busyState(true)
    warn('')
    try {
      let accepted = false
      const ok = await confirm((draft) => {
        if (draft.created !== p.created || draft.onboarding !== p.onboarding) return
        if (p.onboarding !== 'zero' && !needsOnboarding(draft)) return
        selectStart(draft, choice === 'zero' ? 'zero' : 'skipped')
        accepted = true
      })
      if (!ok || !accepted) warn('进度尚未更新，请重试。')
      else if (here === location.hash)
        go(choice === 'zero' ? 'starter/0' : choice === 'known' ? 'lesson/1/0' : 'departure')
    } finally {
      pending.current = false
      busyState(false)
    }
  }
  return { busy: busy || locked, enter, failed }
}

export function ChooseRoute() {
  const { busy, enter, failed } = useStart()
  return (
    <div className="starter-strip journal-action" role="group" aria-label="选择起点">
      <button type="button" className="start-zero" disabled={busy} onClick={() => void enter('zero')}>
        <span className="start-stamp" lang="ja" aria-hidden="true">
          あ
        </span>
        <span>
          <b>从五十音开始</b>
          <small>零基础入门</small>
        </span>
        <ArrowRight />
      </button>
      <button
        type="button"
        className="start-known journal-lesson"
        disabled={busy}
        onClick={() => void enter('known')}
      >
        <span className="start-stamp">
          <Ticket />
        </span>
        <span>
          <b>从第 1 站出发</b>
          <small>已经认识假名</small>
        </span>
        <ChevronRight />
      </button>
      <button
        type="button"
        className="start-placed journal-depart"
        disabled={busy}
        onClick={() => void enter('guide')}
      >
        <span className="start-stamp">
          <MapPin />
        </span>
        <span>
          <b>测一下当前水平</b>
          <small>跳到合适进度</small>
        </span>
        <ChevronRight />
      </button>
      {failed && <p role="alert">{failed}</p>}
    </div>
  )
}

function stageName(p: Profile, day: number) {
  const done = p.steps[day]
  return ['听力', '口语', '精读', '写作', '小测'].filter((s) => done?.includes(s)).length
}

function ZeroReturn() {
  const { go, p } = useApp()
  const { busy, enter, failed } = useStart()
  return (
    <section className="zero-return" aria-label="第 0 站">
      <p>五十音入门</p>
      <button className="btn primary" onClick={() => go('starter/0')}>
        继续学五十音 <ArrowRight />
      </button>
      <button className="link" disabled={busy} onClick={() => void enter('known')}>
        从第 1 站出发
      </button>
      {p.starter?.[0] && <small>拼读进度已保存</small>}
      {failed && <p role="alert">{failed}</p>}
    </section>
  )
}

export function JournalFlow({ d, now }: { d: Course; now: number }) {
  const { p, go } = useApp()
  const day = d.day
  const s = stationProgress(p, day, now)
  const { learned, practiced, passed, current, result, lessonPractice } = s
  const chapter = chapterFor(day)
  const shift = handoffStatus(p, chapter.end)
  const sent = postState(p, chapter).sent
  const atEnd = day === chapter.end
  const optional = stageName(p, day)
  const guide = readGuide(readRecord(p, guideKey))
  const inGuide = guide && !locate(guide)?.complete
  const label = result.submitted ? '继续订正' : result.started ? '继续小测' : '开始小测'
  const count = d.station?.words.length ?? Math.min(6, d.words.length)
  const due = result.due
  const grade = s.carried
    ? '已通关（可补测）'
    : s.mastered
      ? '已掌握'
      : s.cleared
        ? s.independent
          ? '已通过'
          : result.assisted || lessonPractice.helped
            ? '已通过（有提示）'
            : '已通过（已订正）'
        : result.started
          ? result.submitted
            ? '等待订正'
            : '已答 ' + result.answered + '/3 题'
          : !learned || !practiced
            ? '完成学与练后解锁'
            : '3 道题'
  if (s.needsKana) return <ZeroReturn />
  return (
    <div
      className="station-flow journal-action journal-routes"
      data-station={day}
      data-current={current}
      role="group"
      aria-label="本站学习进度"
    >
      {inGuide && (
        <button className="link journal-depart" onClick={() => go('departure')}>
          继续测评
          <ChevronRight />
        </button>
      )}
      {s.skipped && <p className="flow-skipped">已跳过，可随时补学</p>}
      <div
        className={cx('flow-step', current === 'learn' && 'flow-next', learned && 'flow-done')}
        data-complete={learned}
      >
        <span className="flow-badge">01 学</span>
        <div className="flow-copy">
          <strong>词句</strong>
          <small>{count} 个词</small>
        </div>
        <button
          className={cx('journal-lesson btn', current === 'learn' ? 'primary' : 'secondary')}
          aria-description={learned && optional ? '加练已完成 ' + optional + '/5 项' : undefined}
          onClick={() => go(s.learnPath)}
        >
          {learned ? '重温' : '开始学习'}
        </button>
      </div>
      <div
        className={cx('flow-step', current === 'practice' && 'flow-next', practiced && 'flow-done')}
        data-complete={practiced}
      >
        <span className="flow-badge">02 练</span>
        <div className="flow-copy">
          <strong>{taskLabel(day)}</strong>
          <small>
            {practiced
              ? lessonPractice.helped
                ? '已完成（有提示）'
                : lessonPractice.corrected
                  ? '已完成（已改答）'
                  : '已完成'
              : lessonPractice.visited
                ? '第 ' + Math.min(4, lessonPractice.step + 1) + '/4 步'
                : day === 1
                  ? '博多站'
                  : stationPlace(day)}
          </small>
        </div>
        <button
          className={cx('journal-start btn', current === 'practice' ? 'primary' : 'secondary')}
          onClick={() => go(s.practicePath)}
        >
          {practiced ? '回看' : lessonPractice.visited ? '继续' : '开始'}
        </button>
      </div>
      <div
        className={cx('flow-step', current === 'test' && 'flow-next', passed && 'flow-done')}
        data-complete={passed}
      >
        <span className="flow-badge">03 测</span>
        <div className="flow-copy">
          <strong>小测</strong>
          <small>{grade}</small>
        </div>
        <button
          disabled={!learned || !practiced}
          className={cx('journal-test btn', current === 'test' ? 'primary' : 'secondary')}
          onClick={() => go(s.testPath)}
        >
          {s.carried ? '补做小测' : passed ? '看结果' : label}
        </button>
      </div>
      {s.cleared && (
        <>
          <div className="flow-seal" data-mastered={s.mastered}>
            {s.mastered ? <Stamp /> : <Check />}
            <span>
              {s.mastered
                ? '已盖上掌握印'
                : s.carried
                  ? '已通关，补测后可复习'
                  : due
                    ? '今天可以复习'
                    : result.transferred
                      ? '隔日测已通过'
                      : '已通关，明天再练'}
            </span>
            {due && (
              <button type="button" className="link" onClick={() => go(checkpointPath(day, due))}>
                去做{due === 'week' ? '七日测' : '隔日测'}
                <ChevronRight />
              </button>
            )}
          </div>
          <StationNext day={day} compact />
        </>
      )}
      {!learned && atEnd && practiced && (
        <div className="optional-handoff">
          {!shift.completed && (
            <button className="link journal-handoff" onClick={() => go(shift.route)}>
              {shift.underway ? '继续交接 ' + (shift.stage + 1) + '/3' : shift.title}
              <ChevronRight />
            </button>
          )}
          {!sent && (
            <button className="link" onClick={() => go(letterPath(day))}>
              {day === 100 ? '去迎新' : '回一封信'}
              <ChevronRight />
            </button>
          )}
          {sent && (
            <SeasonFork day={day}>
              <button
                className="link journal-onward"
                onClick={() => go(day === 100 ? 'keepsakes/100' : 'journal/' + (day + 1))}
              >
                {day === 100 ? '翻看整本手帐' : '前往' + stationLabel(day + 1)}
                <ArrowRight />
              </button>
            </SeasonFork>
          )}
        </div>
      )}
      {!atEnd && shift.underway && (
        <button className="link journal-handoff" onClick={() => go(shift.route)}>
          继续交接 {shift.stage}/3
          <ChevronRight />
        </button>
      )}
      <KanaTrail day={day} />
      {(day === 61 || ((day === 60 || day === 100) && !learned && !sent && practiced)) && <EditionLink />}
    </div>
  )
}
