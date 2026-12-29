import { readRecord } from '../lib/domains'
import { useEffect, useMemo, useState } from 'react'
import { EditionLink } from '../edition'
import { handoffStatus, SeasonFork } from '../regional'
import { chapterFor, chapterNumber, letterPath, pageArt } from '../story/chapters'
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
import { guideKey, locate, readGuide } from '../departure/guide'
import { afterword } from '../adventure/afterword'
import { adventurePath, stopFor } from '../adventure/route'
import { recalls, recallPath } from '../adventure/memory'
import { resume, sessionKey } from '../adventure/session'
import { cx, dayPath, useApp } from '../lib/app'
import { dayLabel, region, wordId } from '../lib/course'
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
  const step = stepNames.findIndex((s) => !p.steps[day]?.includes(s))
  const mission = stopFor(day)
  const record = mission ? resume(mission, readRecord(p, sessionKey(mission)), 0) : null
  const playing =
    !!mission && !!record && !!readRecord(p, sessionKey(mission)) && record.history.length < mission.steps
  const activeMission = mission && (playing || !record?.firstRun) ? mission : null
  const completedStory = afterword(lesson, record)
  const atEnd = day === chapter.end
  const readLetter = !letter.sent && atEnd
  const handoff = handoffStatus(p, chapter.end)
  const chooseShift = atEnd && !activeMission && !!completedStory && !handoff.completed
  const resumeShift = handoff.underway && !chooseShift
  const keepOnward = chooseShift && letter.sent
  const nearEdition = day === 61 || day === 100 || (day === 60 && !!completedStory)
  const nextMission =
    !activeMission && completedStory && !readLetter && day < 100 ? stopFor(day + 1) : null
  const finale = !!completedStory && day === 100 && letter.sent
  const guest = greeting(day, !!completedStory)
  const imprint = record ? firstMark(p, day, record) : null
  const next = activeMission
    ? {
        route: adventurePath(activeMission),
        title: playing ? '继续委托 ' + ((record?.history.length ?? 0) + 1) + '/4' : activeMission.task,
      }
    : chooseShift
      ? {
          route: handoff.route,
          title: handoff.underway ? '接着办 · ' + (handoff.stage + 1) + '/3' : handoff.title,
        }
      : readLetter
        ? { route: letterPath(day), title: day === 100 ? '去迎新' : '回一封信' }
        : nextMission
          ? { route: adventurePath(nextMission), title: '下一站 · ' + nextMission.task }
          : finale
            ? { route: 'keepsakes/100', title: '翻看整本手帐' }
            : null
  const saved = Object.values(p.items)
    .filter((t) => t.day === day)
    .sort((a, b) => b.at - a.at)
  const activeNote = p.drafts['note:' + day] || saved.find((t) => t.kind === '笔记')?.back
  const mail = readOffice(readRecord(p, officeKey(day)))
  const progress = mail?.round
  const posted = Object.keys(mail?.ledger ?? {}).length
  const completedDays = completed(p)
  const { count, pending, all } = useMemo(() => recalls(p), [p.drafts, p.domains])
  const group = visitPlan(pending, all, day)
  const excerpt = lesson.listen[0]
  const terms = (highlights[day] ?? [0, 1, 2]).map((i) => lesson.words[i]).filter(Boolean)
  const goDay = (n: number) => {
    go('journal/' + n)
  }
  const notes = () => open('笔记', '', lesson.title, day)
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
  const guide = readGuide(readRecord(p, guideKey))
  const picking = guide && !locate(guide)?.complete
  const learnedCore = !!p.steps[day]?.includes('新知')
  const passedQuiz = !!p.steps[day]?.includes('小测')
  const practicedSteps = ['听力', '口语', '精读', '写作'].filter((s) => p.steps[day]?.includes(s)).length
  const isFreshStarter = day === 1 && !count && !completedDays.length && !p.log.length
  const placeName = chapter.place.split('·').at(-1) ?? chapter.place

  return (
    <main className="journal daily-leaf" aria-label="旅行手帐">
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
                {dayLabel(day)}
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
                  ? '翻看第 ' + day + ' 站的照片'
                  : mission
                    ? '进入委托：' + mission.task
                    : '查看明信片和来信'
              }
              onClick={() =>
                go(completedStory ? 'photos/' + day : mission ? adventurePath(mission) : letterPath(day))
              }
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
              {placeName} · {area.level}
            </button>
          </div>
          <div className="journal-story">
            <button className="journal-chapter" onClick={() => go(letterPath(day))}>
              {letter.sent ? <MailOpen /> : <Mail />}
              <span>
                第 {chapterNumber(chapter)} 章 · {chapter.title}
              </span>
              <ChevronRight />
            </button>
            <h1>{lesson.title}</h1>
            <p className="journal-target">
              <span>本课核心</span>
              <strong lang="ja">{lesson.grammar.name}</strong>
              <small>
                {lesson.words.length} 个新词 · {lesson.grammar.tag}
              </small>
            </p>
            <p className="journal-lead">
              {completedStory ||
                (day === 1
                  ? '田中老师递来一本接力手帐。先学完今天的自我介绍，再去帮小晴把捡到的车票交还失主。'
                  : day === 100 && !letter.sent && p.drafts[understoodKey] !== 'phone'
                    ? '开门前，林把昨晚那张地图推到你面前。“他只说了半句。换了你，会怎么接？”'
                    : beat)}
            </p>
          </div>
          {(isFreshStarter || picking) && (
            <div className="starter-strip" aria-label="新手入门分流">
              <button className="starter-card" onClick={() => go('kana')}>
                <b>零基础？先学五十音</b>
                <small>认假名、听发音与描红</small>
              </button>
              <button className="starter-card" onClick={() => go('departure')}>
                <b>{picking ? '接着找起点' : '学过日语？找个起点'}</b>
                <small>三组小任务跳过已会内容</small>
              </button>
            </div>
          )}
          <div className="station-flow journal-action journal-routes" aria-label="本站学练测路线">
            <div className={cx('flow-step', !learnedCore && 'flow-next', learnedCore && 'flow-done')}>
              <span className="flow-badge">01 学</span>
              <div className="flow-copy">
                <strong>新词与语法</strong>
                <small>
                  {learnedCore
                    ? practicedSteps
                      ? '已学新知，已练 ' + practicedSteps + '/4 项技能'
                      : '已学完本课新知'
                    : '先花 3 分钟掌握「' + lesson.grammar.name + '」'}
                </small>
              </div>
              <button
                className={cx('journal-lesson', !learnedCore ? 'btn primary' : 'btn secondary')}
                onClick={() => go(dayPath(day, Math.max(0, step)))}
              >
                {done ? '重温本课' : step > 0 ? '继续学习' : '开始学习'}
              </button>
            </div>
            {next && (
              <div
                className={cx(
                  'flow-step',
                  learnedCore && !completedStory && 'flow-next',
                  completedStory && !chooseShift && !readLetter && 'flow-done',
                )}
              >
                <span className="flow-badge">02 练</span>
                <div className="flow-copy">
                  <strong>情境闯关</strong>
                  <small>
                    {playing
                      ? '进行中 · 第 ' + ((record?.history.length ?? 0) + 1) + ' / 4 步'
                      : completedStory
                        ? '已完成本站委托，可继续推进'
                        : '在' + placeName + '场景里实战运用本课日语'}
                  </small>
                </div>
                <button
                  className={cx(
                    'journal-start',
                    learnedCore ? 'btn primary' : 'btn secondary',
                    !!nextMission && !chooseShift && 'journal-onward',
                  )}
                  onClick={() => go(next.route)}
                >
                  {next.title}
                  <ArrowRight />
                </button>
              </div>
            )}
            <div
              className={cx(
                'flow-step',
                learnedCore && completedStory && !passedQuiz && 'flow-next',
                passedQuiz && 'flow-done',
              )}
            >
              <span className="flow-badge">03 测</span>
              <div className="flow-copy">
                <strong>过关小测</strong>
                <small>{passedQuiz ? '已通过本课检验' : '3 道情境题检测是否真正掌握'}</small>
              </div>
              <button
                className={cx(
                  'btn',
                  learnedCore && completedStory && !passedQuiz ? 'primary' : 'secondary',
                )}
                onClick={() => go(dayPath(day, 5))}
              >
                {passedQuiz ? '再测一次' : '去做小测'}
              </button>
            </div>
            {resumeShift && (
              <button className="link journal-handoff" onClick={() => go(handoff.route)}>
                继续本章交接单 · 已办 {handoff.stage}/3 <ChevronRight />
              </button>
            )}
            {keepOnward ? (
              <SeasonFork day={day}>
                <button
                  className="link journal-onward"
                  onClick={() => go(nextMission ? adventurePath(nextMission) : 'keepsakes/100')}
                >
                  {nextMission ? '下一站 · ' + nextMission.task : '翻看整本手帐'}
                  <ArrowRight />
                </button>
              </SeasonFork>
            ) : nearEdition ? (
              <EditionLink />
            ) : null}
          </div>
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
            <TodayLink />
          )}
          <div className="leaf-footer">
            <button onClick={() => go('kana')}>
              <BookOpen /> 五十音
            </button>
            <button onClick={() => go('letters')}>
              <Mail /> 信箱
            </button>
            <button onClick={() => go('keepsakes/' + day)}>
              <Stamp /> 旅途收藏
            </button>
          </div>
        </section>
      </div>
      <div className="travel-progress journal-progress">
        <span>走过 {count} 站</span>
        <progress aria-label="百日进度" value={completedDays.length} max={100} />
        <span>已学完 {completedDays.length} / 100 课</span>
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
        <span>这一页的练习与笔记</span>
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
            {imprint && day <= 11 && <p className="ink-receipt">初到这站 · {imprint}</p>}
            {(picking || (day === 1 && !count && !guide)) && (
              <button className="journal-depart" onClick={() => go('departure')}>
                {picking ? '接着找起点' : '学过日语？找个起点'} <ChevronRight size={15} />
              </button>
            )}
            <DutyLink source={day} />
            {pending.length > 0 && (
              <button className="journal-recall" onClick={() => go(recallPath(day))}>
                <History />{' '}
                {pending.length > 3
                  ? '回访三站 · 从' + chapterFor(group[0].day).place.split('·').at(-1) + '开始'
                  : pending.length + ' 站等你回访'}{' '}
                <ChevronRight />
              </button>
            )}
            <Picture image="letter-coast" alt="" className="journal-coast" />
          </section>
          <section className="journal-entries">
            <div className="journal-practice">
              <div className="journal-words">
                <h2 className="wash-title">旅途中的日语</h2>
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
                <h2>这一站</h2>
                {[0, 1, 3].map((i) => (
                  <button key={i} onClick={() => go(dayPath(day, i))}>
                    <span aria-hidden="true">{p.steps[day]?.includes(stepNames[i]) && <Check />}</span>
                    {['学新词', '听会话', '', '读课文'][i]}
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
                    ? mission.task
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
                    ? '继续投递 · ' + progress.results.length + ' / ' + progress.ids.length * 2
                    : posted
                      ? '本袋已寄 ' + posted + ' / ' + catalog.voice.mailbags[day - 1].count + ' 词'
                      : '听词投递，再写假名'}
                </small>
              </span>
              <ChevronRight />
            </button>
            {day >= 61 && (
              <button className="journal-recall" onClick={() => go('press/' + day)}>
                <Newspaper size={18} />
                沿途小报 · 校对三句话
                <ChevronRight size={18} />
              </button>
            )}
            <div className="journal-line">
              <h2 className="wash-title">今日一句</h2>
              <div className="row">
                <Japanese text={excerpt.jp} day={day} show={p.furigana} />
                <AudioButton text={excerpt.jp} label="听本课第一句" icon speed={p.speed} />
              </div>
              <p>{excerpt.zh}</p>
            </div>
            <button
              className="journal-souvenir"
              onClick={!p.drafts['note:' + day] && saved.length ? () => open('收藏') : notes}
            >
              <Picture className="journal-dog" image="letter-haru" alt="" />
              <span>
                <strong>
                  {activeNote ? '我的笔记' : saved.length ? '这一页的收藏' : '给自己留句话'}
                </strong>
                <span>
                  {activeNote ||
                    saved
                      .slice(0, 3)
                      .map((t) => t.front)
                      .join('、') ||
                    '点这里写下今天想记住的事。'}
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
