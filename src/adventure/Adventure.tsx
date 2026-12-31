import { activityLabel } from '../lib/feedbackLabels'
import { readRecord } from '../lib/domains'
import { CastFace, cast } from '../cast/CastFace'
import { firstMark, greeting } from '../cast/replies'
import { FirstSoundChoice } from '../sound/Controls'
import { CompanionLine, CompanionGift } from '../bonds'
import { handoffStatus, RegionalLink, SeasonFork } from '../regional'
import { ForwardNote, useEncounter, allowsEncounter } from '../encounter'
import { FinaleLink } from '../finale'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Ear,
  Images,
  Lightbulb,
  RotateCcw,
  Subtitles,
} from 'lucide-react'
import { dayPath, useApp } from '../lib/app'
import { region } from '../lib/course'
import { StationSteps } from '../station/Steps'
import { StationNext } from '../station/StationNext'
import { stationLabel, stationTitle, chapterLabel, stationPlace, taskLabel } from '../station/terminology'
import { stationProgress, atZero } from '../station/progress'
import { enqueue, grammarCue } from '../lib/profile'
import { useLesson } from '../lib/resources'
import { feedback as soundEffect } from '../sound/mix'
import { stop as silence, useAudio } from '../lib/voice'
import { Picture } from '../ui/Loading'
import { useActionView } from '../ui/useActionView'
import { AudioButton } from '../ui/AudioButton'
import { AudioSequence } from '../ui/AudioSequence'
import { Japanese } from '../ui/Japanese'
import { adventurePath, stopFor, type Stop } from './route'
import { chapterFor, pageArt, letterPath } from '../story/chapters'
import { postState } from '../story/post'
import { WeekReminder } from '../weekly/Pins'
import { Atlas } from './Atlas'
import { Morning } from './Morning'
import { Board } from './Board'
import { arrangement, entryValue, renderBoard } from './boards'
import { perform, recalls, recallPath } from './memory'
import { newSeed, resume, sessionKey, type Action, type Session } from './session'
import { taskFor } from './scenes'
import { Scene } from './Scene'
import './adventure.css'

export function Adventure({ id, source }: { id?: string; source?: number }) {
  const { p, go } = useApp()
  const selected = stopFor(Number(id))
  if (selected?.day === 1 && atZero(p) && !p.steps[1]?.includes('新知'))
    return (
      <main className="adventure narrow stack">
        <h1>{stationLabel(0)} 五十音</h1>
        <p>先认出林和田中的名字，再去车厢找人。</p>
        <button className="btn primary" onClick={() => go('starter/0')}>
          接着学五十音 <ArrowRight />
        </button>
        <button className="link" onClick={() => go('journal/1')}>
          回到手帐
        </button>
      </main>
    )
  return selected ? <Play key={selected.day} station={selected} /> : <Atlas source={source} />
}
function Play({ station }: { station: Stop }) {
  const { p, go, confirm, locked } = useApp()
  const course = useLesson(station.day)
  const [seed] = useState(newSeed)
  const feedback = useRef<HTMLDivElement>(null)
  const key = sessionKey(station)
  const raw = readRecord(p, key)
  const s = resume(station, raw, seed)
  const task = taskFor(station, course, s)
  const encounter = useEncounter(station, course, s, raw, task)
  const listening = useAudio()
  const beat = s.history.length
  const { current } = s
  const [busy, setBusy] = useState(false)
  const [transcript, setTranscript] = useState(current.transcript)
  const title = useRef<HTMLHeadingElement>(null)
  const identity = s.seed + ':' + beat
  useLayoutEffect(() => {
    setTranscript(current.transcript)
    title.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
    return silence
  }, [identity])
  // confirm() obtains the profile lock and reads the latest data. A delayed
  // audio callback or stale tab must not undo another device-local step.
  async function dispatch(action: Action) {
    if (!task && action.type !== 'replay') return
    const background = action.type === 'heard' || action.type === 'voice'
    if (!background) setBusy(true)
    let applied = false
    const saved = await confirm((draft) => {
      if (!allowsEncounter(draft, station, course, s, action)) return
      applied = perform(draft, station, course, s, raw, action)
    })
    if (saved && applied && task) {
      if (action.type === 'next' && beat === station.steps - 1) soundEffect('arrival')
      if (action.type === 'answer' || action.type === 'deliver') {
        const value =
          action.type === 'answer'
            ? action.value
            : task.beat
              ? entryValue(task.beat, arrangement(task.beat, current.ink))
              : null
        if (value !== null) soundEffect(task.accepts(value) ? 'check' : 'erase')
      }
    }
    if (action.type === 'showText' && (!saved || !applied)) setTranscript(false)
    if (!background) setBusy(false)
  }
  const ready = !task?.lines || current.transcript || current.plays > 0
  const changed =
    task?.beat && !task.choices.length
      ? entryValue(task.beat, arrangement(task.beat, current.ink)) !== current.last
      : current.parts && current.parts.join(task?.join ?? '') !== current.last
  const failed = current.last && !current.solved && !changed
  const greetingLine = greeting(station.day, current.solved)
  const actor = encounter.actor ?? greetingLine?.actor
  const mood =
    encounter.blocked || failed
      ? 'worry'
      : listening
        ? 'listen'
        : current.solved
          ? current.misses
            ? 'relief'
            : 'happy'
          : encounter.repaired
            ? 'relief'
            : 'normal'
  const receiptImage = pageArt(station.day)
  const showResult = !!(current.solved || failed)
  // On a short phone, the old feedback was hidden behind the fixed bottom bar.
  useEffect(() => {
    if (!showResult && !current.hint) return
    const frame = requestAnimationFrame(() => {
      const el = feedback.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const lower = window.innerHeight - 84
      if (rect.bottom > lower || rect.top < 65)
        el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [showResult, current.hint, current.last])
  const actionArea = useActionView(
    !!task?.lines &&
      ready &&
      !showResult &&
      !encounter.blocked &&
      !current.hint &&
      identity + (transcript ? ':open' : ':listen'),
  )
  const submitted =
    task?.beat && !task.choices.length ? renderBoard(task.beat, current.ink ?? []) : current.last
  const next = () => {
    silence()
    void dispatch({ type: 'next' })
  }
  return (
    <main className="adventure narrow stack">
      <div className="row split">
        <button className="link" onClick={() => go('journal/' + station.day)}>
          <ArrowLeft />
          回到手帐
        </button>
        <button className="link" onClick={() => go('adventure/list/' + station.day)}>
          全部委托 <ChevronRight />
        </button>
      </div>
      <section className="paper pad stack scene-sheet">
        <div className="row split small muted">
          <span>
            {chapterLabel(station.day)} {stationLabel(station.day)}（{region(station.day).level}）
          </span>
          <span>
            第 {Math.min(beat + 1, station.steps)}/{station.steps} 步
          </span>
        </div>
        <h1 ref={title} tabIndex={-1}>
          {stationTitle(station.day)}
        </h1>
        <StationSteps day={station.day} />
        {task && <div className="station-task">{taskLabel(station.day)}</div>}
        {task && (
          <div className="scene-progress" aria-hidden="true">
            {Array.from({ length: 4 }, (_, i) => (
              <i
                key={i}
                className={
                  i < beat || (i === beat && current.solved) ? 'done' : i === beat ? 'active' : ''
                }
              />
            ))}
          </div>
        )}
        {task ? (
          <div className="stack scene-step" key={identity}>
            {!p.steps[station.day]?.includes('新知') && beat === 0 && !current.solved && (
              <div className="prestudy-cue">
                <span>
                  本站句式 <strong lang="ja">{course.grammar.name}</strong>
                </span>
                <button className="link" onClick={() => go(dayPath(station.day, 0))}>
                  先学词句 <ArrowRight size={15} />
                </button>
              </div>
            )}
            {station.day === 1 && beat === 0 && !current.solved && <FirstSoundChoice />}
            {beat === 0 && !current.solved && <CompanionLine day={station.day} />}
            {course.trip && beat === 0 && (
              <div className="trip-intro">
                <Picture image={receiptImage} alt={stationPlace(station.day) + '寄来的明信片'} />
                <p>{course.trip.intro}</p>
              </div>
            )}
            {task.beat?.note && (
              <div className="scene-note">
                <p lang="ja">{task.beat.note}</p>
              </div>
            )}
            {actor && greetingLine ? (
              <div className="scene-line" data-reaction={mood}>
                <CastFace actor={actor} mood={mood} size={76} />
                <div>
                  <small>
                    {cast[actor]}
                    {listening ? '（正在听）' : ''}
                  </small>
                  <h2>{task.prompt}</h2>
                </div>
              </div>
            ) : (
              <h2>{task.prompt}</h2>
            )}
            {task.lines && (
              <>
                <div className="row wrap split">
                  {task.seats ? (
                    <div className="platform-calls" role="group" aria-label="两位旅客的自我介绍">
                      {task.lines.map((line, i) => {
                        const heard = Boolean(current.voices?.[i])
                        return (
                          <div key={i} data-heard={heard}>
                            <AudioSequence
                              lines={[line]}
                              rate={p.speed}
                              label={task.seats![i] + (heard ? '（已听）' : '')}
                              after={() => void dispatch({ type: 'voice', side: i === 0 ? 0 : 1 })}
                            />
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <AudioSequence
                      lines={task.lines}
                      rate={p.speed}
                      label={current.plays ? '再听一遍' : '听对话'}
                      after={() => void dispatch({ type: 'heard' })}
                    />
                  )}
                  <button
                    className="link"
                    disabled={busy || locked}
                    aria-expanded={transcript}
                    onClick={() => {
                      if (!transcript && !current.transcript) void dispatch({ type: 'showText' })
                      setTranscript(!transcript)
                    }}
                  >
                    <Subtitles />
                    {transcript ? '收起原文' : '看日文'}
                  </button>
                </div>
                {transcript && (
                  <div className="scene-script">
                    {task.lines.map((line, i) => (
                      <p key={i}>
                        {task.seats && <small>{task.seats[i]}　</small>}
                        <Japanese day={station.day} text={line} interactive={false} />
                      </p>
                    ))}
                  </div>
                )}
                {!ready && (
                  <p className="small muted">
                    <Ear size={15} />{' '}
                    {task.seats ? '听完两段介绍再交票，也可以看日文' : '先听录音或看日文'}
                  </p>
                )}
              </>
            )}
            {!current.solved && (
              <div className="scene-controls" ref={actionArea}>
                {station.day === 6 && beat === 0 && task.beat?.mode === 'dial' ? (
                  <Morning
                    b={task.beat}
                    s={s}
                    disabled={busy || locked || !ready || encounter.blocked}
                    send={(action) => {
                      if (action.type === 'deliver') silence()
                      void dispatch(action)
                    }}
                  />
                ) : task.beat ? (
                  <Board
                    day={station.day}
                    b={task.beat}
                    s={s}
                    disabled={busy || locked || !ready || encounter.blocked}
                    send={(action) => {
                      if (action.type === 'answer' || action.type === 'deliver') silence()
                      void dispatch(action)
                    }}
                  />
                ) : (
                  <Scene
                    session={s}
                    task={task}
                    course={course}
                    disabled={busy || !ready || locked || encounter.blocked}
                    edit={(field, value) => void dispatch({ type: 'edit', field, value })}
                    submit={(value, repeat) => {
                      silence()
                      void dispatch({ type: 'answer', value, repeat })
                    }}
                  />
                )}
              </div>
            )}
            {beat === 0 && !course.trip && !task.seats && current.solved && (
              <Picture className="scene-postcard" image={receiptImage} alt="" />
            )}
            {current.solved && current.last && !task.branch && (
              <div className="submission">
                <small>已交付</small>{' '}
                <span lang={/[ぁ-ヺ]/.test(submitted || '') ? 'ja' : undefined}>{submitted}</span>
                {station.day === 1 && beat === 3 && (
                  <AudioButton
                    icon
                    label="听林的自我介绍"
                    text={course.grammar.example}
                    speed={p.speed}
                  />
                )}
                {station.day === 7 && beat === 3 && (
                  <AudioButton icon label="听点餐范读" text={course.translation[1]} speed={p.speed} />
                )}
              </div>
            )}
            <div ref={feedback} className="scene-outcome">
              <div role="status" aria-live="polite">
                {failed && (
                  <p className="feedback warn">
                    {encounter.reminder ?? activityLabel(task.feedback(current.last!))}
                  </p>
                )}
                {current.solved && (
                  <p className="feedback good">
                    {task.branch && station.day === 2
                      ? current.last === '林'
                        ? '林拿回了伞。'
                        : '店员替林取回了伞。'
                      : task.branch && course.trip
                        ? '你选择了「' + current.last + '」。'
                        : activityLabel(task.success)}
                  </p>
                )}
              </div>
              {encounter.panel}
              {current.solved ? (
                <button className="btn primary" disabled={busy} onClick={next}>
                  {beat + 1 === station.steps ? '完成委托' : '继续'}
                  <ArrowRight />
                </button>
              ) : encounter.blocked ? null : current.hint ? (
                <p className="feedback">{activityLabel(task.hint)}</p>
              ) : (
                <button
                  className="link"
                  disabled={busy || locked}
                  onClick={() => void dispatch({ type: 'help' })}
                >
                  <Lightbulb />
                  看提示
                </button>
              )}
            </div>
          </div>
        ) : (
          <Receipt
            station={station}
            session={s}
            replay={() => void dispatch({ type: 'replay', seed: newSeed() })}
          />
        )}
      </section>
    </main>
  )
}

function Receipt({ station, session, replay }: { station: Stop; session: Session; replay: () => void }) {
  const { p, go, confirm } = useApp()
  const course = useLesson(station.day)
  const cue = grammarCue(course)
  const history = session.history
  const day = station.day
  const progress = stationProgress(p, day)
  const next = day === 100 ? null : stopFor(day + 1)
  const { pending } = recalls(p)
  const chapter = chapterFor(day)
  const arrived = day === chapter.end
  const answered = postState(p, chapter).sent
  const first = session.firstRun ?? history
  const firstMiss = first.reduce((n, item) => n + item.misses, 0)
  const replayed =
    (session.cleared !== undefined &&
      session.firstAt !== undefined &&
      session.updated !== session.firstAt) ||
    JSON.stringify(first) !== JSON.stringify(history)
  const route = course.trip?.fork
  const mark = firstMark(p, day, session)
  const reply = greeting(day, true)
  const needsShift = arrived && !handoffStatus(p, day).completed

  const audio = history.filter((a) => a.plays || a.transcript)
  const listens = audio.reduce((n, a) => n + a.plays, 0)
  const misses = history.reduce((n, a) => n + a.misses, 0)
  const hints = history.filter((a) => a.hint).length
  return (
    <div className="stack">
      {reply ? (
        <div className="scene-witness">
          <CastFace actor={reply.actor} mood={misses ? 'relief' : 'happy'} size={82} />
          <p>{reply.text}</p>
        </div>
      ) : (
        <Picture image="letter-haru" className="receipt-haru" alt="" />
      )}
      <h2>
        <Check /> 委托完成
      </h2>
      {day <= 11 && mark && <span className="route-imprint">初访记录（{mark}）</span>}
      {course.trip && route && (
        <div className="order-slip ticket-stub">
          <small>
            {stationLabel(day)} {history[route.at]?.last}
          </small>
          <p>{course.trip.ending}</p>
        </div>
      )}
      {station.day === 1 && (
        <div className="order-slip ticket-stub">
          <small>博多站票根</small>
          <p lang="ja">{history[3].last}</p>
          <p>
            在博多站把票交给了{history[0].last}的旅客，又帮
            {history[1].last === '听林的留言' ? '林' : '田中'}填好了报名卡。
          </p>
        </div>
      )}
      <p>
        {[
          audio.some((a) => a.transcript) ? '看过日文' : '',
          listens ? '听了 ' + listens + ' 次录音' : '',
          misses ? '改了 ' + misses + ' 次' : '一次完成',
          hints ? '用过提示' : '未看提示',
        ]
          .filter(Boolean)
          .join('，')}
      </p>
      {replayed && (
        <p className="small muted">
          第一次来时，{firstMiss ? '改了 ' + firstMiss + ' 次' : '一次完成'}
          {first.some((h) => h.transcript || h.hint) ? '，看过原文或提示' : ''}。
        </p>
      )}
      {!progress.cleared ? (
        <div className="scene-check">
          <button className="btn primary" onClick={() => go(progress.nextPath)}>
            {progress.learned ? progress.nextLabel : '先学词句'}
            <ArrowRight />
          </button>
          <button className="link" onClick={() => go(dayPath(day, 1))}>
            加练听说读写
            <ChevronRight />
          </button>
        </div>
      ) : (
        <StationNext day={day} />
      )}
      <ForwardNote day={day} session={session} />
      <CompanionGift day={day} />
      {!progress.learned && (
        <div className="stack route-onward">
          <FinaleLink day={day} />
          {arrived && day > 11 && <RegionalLink day={day} />}
          {arrived && !answered && day !== 100 && (
            <button
              className={needsShift ? 'btn secondary' : 'btn primary'}
              onClick={() => go(letterPath(day))}
            >
              翻开本章来信 <ArrowRight />
            </button>
          )}
          <SeasonFork day={day}>
            {next ? (
              <button className="link onward-story" onClick={() => go(adventurePath(next))}>
                下一站 {taskLabel(next.day)} <ArrowRight />
              </button>
            ) : (
              <button
                className={needsShift ? 'btn secondary' : 'btn primary'}
                onClick={() => go(answered ? 'keepsakes/100' : letterPath(day))}
              >
                {answered ? '翻看整本手帐' : '去教室门口迎新'} <ArrowRight />
              </button>
            )}
          </SeasonFork>
          {pending.length > 0 && (
            <button className="link" onClick={() => go(recallPath(day))}>
              回访（{pending.length} 站） <ChevronRight />
            </button>
          )}
        </div>
      )}
      <p className="small muted">
        {misses > 0 ? '下次回访，换个场景再练一次。' : '隔几站，小晴会带来一道新问题。'}
      </p>
      <WeekReminder day={day} />
      <section className="receipt-line">
        <small>本站例句</small>
        <div className="row split">
          <Japanese text={course.grammar.example} day={day} />
          <AudioButton icon text={course.grammar.example} label="听这句话" speed={p.speed} />
        </div>
        <p>{course.grammar.zh}</p>
        <p className="small muted">{course.grammar.meaning}</p>
      </section>
      <button
        className="btn secondary"
        disabled={!!p.cards[cue.id]}
        onClick={() => void confirm((draft) => enqueue(draft, cue))}
      >
        {p.cards[cue.id] ? '已加入复习' : '加入复习'}（{course.grammar.name}）
      </button>
      {(!arrived || answered) && (
        <button className="link" onClick={() => go(letterPath(station.day))}>
          {answered ? '重读本章来信' : '翻开本章来信'} <ArrowRight />
        </button>
      )}
      <button className="btn secondary" onClick={() => go(dayPath(station.day))}>
        回看词句 <ArrowRight />
      </button>
      <button className="link" onClick={() => go(dayPath(station.day, 3))}>
        阅读课文 <ArrowRight />
      </button>
      <button className="link" onClick={() => go('photos/' + day)}>
        <Images />
        查看本站照片
        <ChevronRight />
      </button>
      <div className="row split wrap">
        <button className="link" onClick={replay}>
          <RotateCcw />
          再玩一次
        </button>
        <button className="link" onClick={() => go('adventure/list/' + station.day)}>
          选下一站 <ChevronRight />
        </button>
      </div>
      <small className="muted">委托计入本站练习。小测和跨日复习单独记录。</small>
    </div>
  )
}
