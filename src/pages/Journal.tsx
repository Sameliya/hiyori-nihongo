import { readRecord } from '../lib/domains'
import { useEffect, useMemo, useState } from 'react'
import { EditionLink } from '../edition'
import { ChooseRoute, JournalFlow } from '../station/JournalFlow'
import { stationLabel, stationPlace, stationTitle, chapterLabel, taskLabel } from '../station/terminology'
import { stationProgress, stationTotals, needsOnboarding } from '../station/progress'
import { chapterFor, letterPath, pageArt } from '../story/chapters'
import { CastFace } from '../cast/CastFace'
import { greeting, firstMark } from '../cast/replies'
import { TodayLink } from '../today'
import { feedback } from '../sound/mix'
import { WeekReminder } from '../weekly/Pins'
import { visitPlan } from '../adventure/visitPlan'
import { understoodKey } from '../story/Handoff'
import { postState } from '../story/post'
import {
  Mail,
  MailOpen,
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
  List,
  ChevronDown,
  MapPin,
  NotebookPen,
  History,
  PencilLine,
  Newspaper,
  Stamp,
} from 'lucide-react'
import { DutyLink } from '../duty/Book'
import { currentWork } from '../study/resume'
import { afterword } from '../adventure/afterword'
import { adventurePath, stopFor } from '../adventure/route'
import { recalls, recallPath } from '../adventure/memory'
import { resume, sessionKey } from '../adventure/session'
import { dayPath, useApp } from '../lib/app'
import { region, wordId } from '../lib/course'
import { completed, dayDone, stepNames } from '../lib/profile'
import { officeKey, readOffice, finished } from '../postoffice/game'
import { catalog, useLesson } from '../lib/resources'
import { stop } from '../lib/voice'
import { AudioButton } from '../ui/AudioButton'
import { DayPicker } from '../ui/DayPicker'
import { Japanese } from '../ui/Japanese'
import { Picture } from '../ui/Loading'
import './journal.css'
import './cover.css'

const highlights: Record<number, number[]> = { 1: [3, 4, 8], 2: [4, 8, 9], 7: [1, 6, 9], 91: [0, 4, 8] }
const diaryDate = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' })

export function Journal({ day, returnTo }: { day: number; returnTo?: string }) {
  const { p, go, open } = useApp()
  const [opened, folding] = useState(returnTo === 'advanced')
  const [picker, pick] = useState(false)
  const lesson = useLesson(day)
  const area = region(day)
  const chapter = chapterFor(day)
  const letter = postState(p, chapter)
  const beat = chapter.beats[day - chapter.start]
  const done = dayDone(p, day)
  const mission = stopFor(day)
  const record = mission ? resume(mission, readRecord(p, sessionKey(mission)), 0) : null
  const playing =
    !!mission && !!record && !!readRecord(p, sessionKey(mission)) && record.history.length < mission.steps
  const activeMission = mission && (playing || !record?.firstRun) ? mission : null
  const completedStory = afterword(lesson, record)
  const nearEdition = day === 61 || day === 100
  const placeName = stationPlace(day)
  const isFirst = day === 1 && needsOnboarding(p)
  const guest = greeting(day, !!completedStory)
  const imprint = record ? firstMark(p, day, record) : null
  const saved = Object.values(p.items)
    .filter((t) => t.day === day)
    .sort((a, b) => b.at - a.at)
  const activeNote = p.drafts['note:' + day] || saved.find((t) => t.kind === '笔记')?.back
  const mail = readOffice(readRecord(p, officeKey(day)))
  const progress = mail?.round
  const posted = Object.keys(mail?.ledger ?? {}).length
  const completedDays = completed(p)
  const { pending, all } = useMemo(() => recalls(p), [p.drafts, p.domains])
  const group = visitPlan(pending, all, day)
  const excerpt = lesson.listen[0]
  const terms = (highlights[day] ?? [0, 1, 2]).map((i) => lesson.words[i]).filter(Boolean)
  const goDay = (n: number) => {
    go('journal/' + n)
  }
  const notes = () => open('笔记', '', stationTitle(day), day)
  useEffect(() => () => stop(), [day])
  useEffect(() => {
    if (returnTo === 'advanced' && opened)
      document
        .querySelector('.leaf-content .journal-progress')
        ?.scrollIntoView({ block: 'end', behavior: 'instant' })
  }, [returnTo, opened])
  const bookmark = useMemo(() => currentWork(p, catalog.trials), [p.attempts, p.drafts, p.domains])
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!bookmark?.deadline) return
    function tick() {
      setNow(Date.now())
    }
    tick()
    window.addEventListener('focus', tick)
    const timer = window.setInterval(tick, 15000)
    return () => {
      window.removeEventListener('focus', tick)
      clearInterval(timer)
    }
  }, [bookmark?.deadline])
  const flow = stationProgress(p, day, now)
  const nextReview = flow.result.nextAt
  useEffect(() => {
    if (!nextReview || nextReview <= now) return
    function tick() {
      setNow(Date.now())
    }
    const timer = window.setTimeout(
      tick,
      Math.min(2147483647, Math.max(30, nextReview - Date.now() + 10)),
    )
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [nextReview, now])
  const totals = useMemo(
    () => stationTotals(p),
    [
      p.steps,
      p.domains?.adventure,
      p.drafts,
      p.checkpoints,
      p.starter,
      p.placement,
      p.onboarding,
      p.legacyStations,
    ],
  )
  const initial = flow.needsKana ? 'starter/0' : flow.nextPath

  return (
    <main className="journal daily-leaf" data-first={isFirst} aria-label="旅行手帐">
      <div className="journal-paper">
        <section className="journal-intro">
          <div className="leaf-toolbar">
            <button className="leaf-index" aria-label="目录" onClick={() => pick(true)}>
              <List /> 目录
            </button>
            <span className="leaf-date">{diaryDate.format(new Date())}</span>
            <div className="journal-move">
              <button disabled={day === 1} onClick={() => goDay(day - 1)} aria-label="上一页">
                <ChevronLeft />
              </button>
              <button className="journal-day" onClick={() => pick(true)}>
                {stationLabel(day)}
              </button>
              <button disabled={day === 100} onClick={() => goDay(day + 1)} aria-label="下一页">
                <ChevronRight />
              </button>
            </div>
          </div>
          <div className="leaf-landscape">
            <button
              className="journal-photo"
              aria-label={
                completedStory
                  ? '已收下，翻看' + stationLabel(day) + '的照片'
                  : isFirst
                    ? '从五十音开始'
                    : flow.nextLabel
              }
              onClick={() => go(completedStory ? 'photos/' + day : isFirst ? 'starter/0' : initial)}
            >
              <Picture key={day} image={pageArt(day)} alt="" />
              {completedStory && <span className="photo-mark">已收下</span>}
            </button>
            {guest && (
              <CastFace
                actor={guest.actor}
                mood={completedStory ? 'happy' : playing ? 'listen' : 'normal'}
                size={108}
              />
            )}
            <button className="journal-place" onClick={() => go('map/' + day)}>
              <MapPin />
              {placeName}
            </button>
          </div>
          <div className="journal-story">
            <button className="journal-chapter" onClick={() => go(letterPath(day))}>
              {letter.sent ? <MailOpen /> : <Mail />}
              <span>{chapterLabel(day)}</span>
              <ChevronRight />
            </button>
            <h1>{stationTitle(day)}</h1>
            {!isFirst && (
              <p className="journal-target">
                <span>句式</span>
                <strong lang="ja">{lesson.grammar.name}</strong>
                <small>{area.level}</small>
              </p>
            )}
            {!isFirst && (
              <p className="journal-lead">
                {completedStory ||
                  (day === 1
                    ? '小晴捡到一张车票。先听听两位旅客怎么介绍自己。'
                    : day === 100 && !letter.sent && p.drafts[understoodKey] !== 'phone'
                      ? '开门前，林把昨晚那张地图推到你面前。“他只说了半句。换了你，会怎么接？”'
                      : beat)}
              </p>
            )}
          </div>
          {isFirst ? <ChooseRoute /> : <JournalFlow d={lesson} now={now} />}
          {bookmark ? (
            <button className="journal-recall journal-resume" onClick={() => go(bookmark.route)}>
              <Bookmark />
              <span>
                <b>{bookmark.name}</b>
                <small>
                  {bookmark.deadline && bookmark.deadline <= now ? '时间已到，查看答卷' : bookmark.detail}
                </small>
              </span>
              <ChevronRight />
            </button>
          ) : (
            !isFirst && <TodayLink />
          )}
          <div className="leaf-footer">
            <button onClick={() => go('kana')}>
              <BookOpen /> 五十音
            </button>
            <button onClick={() => go('letters')}>
              <Mail /> 信箱
            </button>
            <button onClick={() => go('keepsakes/' + day)}>
              <Stamp /> 旅途纪念
            </button>
          </div>
        </section>
      </div>
      <div className="travel-progress journal-progress">
        <span>通关 {totals.cleared}/100 站</span>
        <progress aria-label="百站进度" value={totals.cleared} max={100} />
        <span>掌握印 {totals.mastered}</span>
        <span className="visually-hidden course-count" data-count={completedDays.length}>
          全套加练 {completedDays.length} 课
        </span>
      </div>
      <button
        className="leaf-more"
        aria-controls="extras"
        aria-expanded={opened}
        onClick={() => {
          feedback('paper')
          folding(!opened)
        }}
      >
        <span>本页笔记与词汇</span>
        <ChevronDown />
      </button>
      {day >= 61 && !nearEdition && <EditionLink />}
      {opened && (
        <div id="extras" className="leaf-content">
          <section className="journal-intro leaf-side">
            {bookmark && <TodayLink />}
            <div className="leaf-shortcuts">
              <button onClick={() => go('adventure/list/' + day)}>
                <Flag />
                委托
              </button>
              <button onClick={() => open('收藏')}>
                <Bookmark />
                收藏
              </button>
              <button onClick={notes}>
                <NotebookPen />
                笔记
              </button>
            </div>
            {imprint && day <= 11 && <p className="ink-receipt">初次到访，{imprint}</p>}
            <DutyLink source={day} />
            {pending.length > 0 && (
              <button className="journal-recall" onClick={() => go(recallPath(day))}>
                <History />{' '}
                {pending.length > 3
                  ? '从' + stationPlace(group[0].day) + '起回访三站'
                  : pending.length + ' 站等你回访'}{' '}
                <ChevronRight />
              </button>
            )}
            <Picture image="letter-coast" alt="" className="journal-coast" />
          </section>
          <section className="journal-entries">
            <div className="journal-practice">
              <div className="journal-words">
                <h2 className="wash-title">本站词汇</h2>
                {terms.map((w) => (
                  <div key={wordId(w)} className="journal-term">
                    <button onClick={() => open('词典', w.term, w.example, day)}>
                      <strong lang="ja">{w.term}</strong>
                      <span>{w.zh}</span>
                    </button>
                    <AudioButton text={wordId(w)} label={'听' + w.term} icon speed={p.speed} />
                  </div>
                ))}
              </div>
              <aside className="journal-memo">
                <h2>本站练习</h2>
                {[0, 1, 3].map((i) => (
                  <button key={i} onClick={() => go(dayPath(day, i))}>
                    <span aria-hidden="true">{p.steps[day]?.includes(stepNames[i]) && <Check />}</span>
                    {['词句', '听写', '', '阅读'][i]}
                    {p.steps[day]?.includes(stepNames[i]) && (
                      <span className="visually-hidden">已完成</span>
                    )}
                  </button>
                ))}
                <button
                  className="journal-mission"
                  onClick={() => go(mission && !activeMission ? adventurePath(mission) : letterPath(day))}
                >
                  {(mission && !activeMission ? record?.firstRun : letter.sent) ? <Stamp /> : <Flag />}
                  {mission && !activeMission
                    ? taskLabel(mission.day)
                    : letter.sent
                      ? '重读来信'
                      : day > 91 && day < 100
                        ? '未寄的信'
                        : '拆开来信'}
                </button>
              </aside>
            </div>
            <button className="office-access journal-counter" onClick={() => go('office/' + day)}>
              <Picture image="office-parcel" alt="" />
              <span>
                <strong>车站小邮局</strong>
                <small>
                  {progress && !finished(progress)
                    ? '已投递 ' + progress.results.length + '/' + progress.ids.length * 2
                    : posted
                      ? '已寄 ' + posted + '/' + catalog.voice.mailbags[day - 1].count + ' 词'
                      : '听词写假名'}
                </small>
              </span>
              <ChevronRight />
            </button>
            {day >= 61 && (
              <button className="journal-recall" onClick={() => go('press/' + day)}>
                <Newspaper size={18} />
                校对沿途小报
                <ChevronRight size={18} />
              </button>
            )}
            <div className="journal-line">
              <h2 className="wash-title">今日一句</h2>
              <div className="row">
                <Japanese text={excerpt.jp} day={day} show={p.furigana} />
                <AudioButton text={excerpt.jp} label="听第一句" icon speed={p.speed} />
              </div>
              <p>{excerpt.zh}</p>
            </div>
            <button
              className="journal-souvenir"
              onClick={!p.drafts['note:' + day] && saved.length ? () => open('收藏') : notes}
            >
              <Picture className="journal-dog" image="letter-haru" alt="" />
              <span>
                <strong>{activeNote ? '我的笔记' : saved.length ? '本页收藏' : '写笔记'}</strong>
                <span>
                  {activeNote ||
                    saved
                      .slice(0, 3)
                      .map((t) => t.front)
                      .join('、') ||
                    '记下今天的一句话'}
                </span>
              </span>
              <PencilLine />
            </button>
          </section>
          {(completedStory || done) && <WeekReminder day={day} />}
          <div className="journal-stamps">
            <button onClick={() => go('kana')}>五十音</button>
            <button onClick={() => go(recallPath(day))}>
              <History size={17} />
              回访记录
            </button>
          </div>
          <div className="journal-progress">
            <button onClick={() => go('advanced/' + day)}>
              N1 词汇加练 <ArrowRight />
            </button>
          </div>
          {day >= 86 && (
            <button className="link study-open" onClick={() => go('readiness')}>
              查看 N1 备考记录 <ChevronRight />
            </button>
          )}
        </div>
      )}
      {picker && <DayPicker day={day} choose={goDay} close={() => pick(false)} />}
    </main>
  )
}
