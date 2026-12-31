import { useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Images,
  MailOpen,
  NotebookPen,
  Stamp,
} from 'lucide-react'
import { chapterFor, chapters, letterPath } from './chapters'
import { memoKey, postState } from './post'
import { DutyLink, DutyTally, useShifts } from '../duty/Book'
import { passport } from '../adventure/memory'
import { adventurePath, journalDay, stopFor } from '../adventure/route'
import { cx, useApp } from '../lib/app'
import { chapterLabel, stationLabel, stationTitle, taskLabel } from '../station/terminology'
import { Flipbook } from '../ui/Flipbook'
import { WeekCollection } from '../weekly/Pins'
import { BondsBook } from '../bonds'
import { handoffStatus } from '../regional'
import { Picture } from '../ui/Loading'
import { Modal } from '../ui/Modal'
import type { Chapter } from './types'
import './keepsakes.css'

export function PawStamp({ play }: { play: boolean }) {
  return (
    <Flipbook
      play={play}
      sheet="stamp-haru"
      still="stamp-rest"
      alt="小晴把爪印盖在信上"
      className="paw-stamp"
      cols={5}
      rows={4}
    />
  )
}

export function Keepsakes({ source }: { source?: number }) {
  const { p, go, open } = useApp()
  const [selected, pick] = useState<Chapter | null>(null)
  const day = source ?? journalDay(p)
  const duties = useShifts(day)
  const { all, count } = useMemo(() => passport(p), [p])
  const posts = chapters.map((c) => {
    const active = postState(p, c).sent
    const days = Array.from({ length: c.end - c.start + 1 }, (_, i) => c.start + i)
    const done = days.filter((d) => !!all.get(d)?.firstRun)
    return {
      c,
      active,
      days,
      done,
      full: active && days.length === done.length,
      handoff: handoffStatus(p, c.end),
    }
  })
  const holding = posts.filter((c) => c.active)
  const stamped = posts.filter((c) => c.full)
  const outstanding = posts.filter(({ handoff }) => !handoff.completed)
  const cleared = posts.length - outstanding.length
  const upcoming =
    outstanding.find(({ handoff }) => handoff.underway) ??
    outstanding.find(({ c, done }) => done.includes(c.end)) ??
    outstanding[0]
  const chosen = posts.find((x) => x.c === selected)
  const missing = chosen?.days.find((d) => !chosen.done.includes(d))
  const notes = chosen
    ? Object.values(p.items)
        .filter((i) => i.kind === '笔记' && chosen.days.includes(i.day))
        .sort((a, b) => a.day - b.day)
    : []
  return (
    <main className="objects-book">
      <nav className="post-nav">
        <button onClick={() => go('journal/' + day)}>
          <ArrowLeft />
          回到手帐
        </button>
        <button onClick={() => go('letters')}>
          全部来信
          <ChevronRight />
        </button>
      </nav>
      <div className="album-cover">
        <div>
          <h1>旅途纪念</h1>
          <p>
            已收下 {holding.length}/{chapters.length} 件，走过 {count} 站
          </p>
          <small>寄出回信就能收下纪念物。回信和本章委托全部完成后，可盖到访章。</small>
        </div>
        <PawStamp play={false} />
      </div>
      <div className="keepsake-shelves">
        <button className="album-browse" onClick={() => go('photos/' + day)}>
          <Images />
          沿途相册（{count} 张）
          <ChevronRight />
        </button>
        <button className="album-browse" onClick={() => open('成就')}>
          <Stamp />
          加练御朱印
          <ChevronRight />
        </button>
      </div>
      <section className="handoff-records" aria-label="章末交接单">
        <div className="row split">
          <h2>章末交接单</h2>
          <span>
            已办 {cleared}/{chapters.length} 章
          </span>
        </div>
        <progress aria-label="已办妥的交接单" value={cleared} max={chapters.length} />
        <small>每章有三项交接，进度和到访章分开记录。</small>
        {upcoming && (
          <button className="link handoff-continue" onClick={() => go(upcoming.handoff.route)}>
            {chapterLabel(upcoming.c.start)} {upcoming.handoff.underway ? '继续' : ''}
            {upcoming.handoff.title}
            <ChevronRight />
          </button>
        )}
        <details>
          <summary>全部交接单</summary>
          <ol className="handoff-list">
            {posts.map(({ c, handoff }) => (
              <li key={c.id}>
                <button data-end={c.end} onClick={() => go(handoff.route)}>
                  <span>{chapterLabel(c.start)}</span>
                  <small>
                    {handoff.underway
                      ? (handoff.completed ? '重玩 ' : '已办 ') + handoff.stage + '/3'
                      : handoff.completed
                        ? '已办妥'
                        : '未办'}
                  </small>
                  <ChevronRight size={16} />
                </button>
              </li>
            ))}
          </ol>
        </details>
      </section>
      <WeekCollection />
      <BondsBook />
      {stamped.length === chapters.length && (
        <article className="last-leaf">
          <small>第一季《沿途来信》</small>
          <h2 className="wash-title">给下一位旅行者</h2>
          <p>十七个邮戳，最后一枚印在封底。林把这本手帐放回博多的早餐桌，扉页上又多了一句话。</p>
          <blockquote>{p.drafts[memoKey(chapterFor(100))] || '说完第一句，记得等一等。'}</blockquote>
          <button className="link" onClick={() => go('lesson/100/4/essay')}>
            给林写一封信 <ArrowRight />
          </button>
          <button className="link" onClick={() => go('readiness')}>
            查看 N1 备考记录 <ArrowRight />
          </button>
          <button className="link" onClick={() => go('edition')}>
            跟林去东京编辑部 <ArrowRight />
          </button>
        </article>
      )}
      {stamped.length === chapters.length && (
        <>
          <DutyLink source={day} showAll />
          <DutyTally book={duties} />
        </>
      )}
      <div className="album-grid">
        {posts.map(({ c, active, full, done, days }) => (
          <button className={cx('album-spot', full && 'stamped')} key={c.id} onClick={() => pick(c)}>
            <small>{chapterLabel(c.start)}</small>
            <div className="object-frame">
              {active ? (
                <Picture image={'token-' + c.id} alt={c.item} />
              ) : (
                <span className="empty-object">
                  <MailOpen />
                </span>
              )}
              {full && <span className="arrival">到访</span>}
            </div>
            <strong>{active ? c.item : c.title}</strong>
            <small>
              {active ? '已收下' : '未回信'}　{done.length}/{days.length} 站
            </small>
          </button>
        ))}
      </div>
      <div className="post-nav">
        <span>
          到访章 {stamped.length}/{chapters.length}
        </span>
        <button onClick={() => go('adventure/list/' + day)}>
          沿途委托 <ArrowRight />
        </button>
      </div>
      {chosen && selected && (
        <Modal title={chapterLabel(selected.start)} onClose={() => pick(null)}>
          <article className="object-card stack">
            {chosen.active && (
              <Picture className="object-full" image={'token-' + selected.id} alt={selected.item} />
            )}
            <h2>{chosen.active ? selected.item : selected.title}</h2>
            <p>{chosen.active ? selected.reply : selected.intro}</p>
            {chosen.active && p.drafts[memoKey(selected)] && (
              <blockquote>你的留言「{p.drafts[memoKey(selected)]}」</blockquote>
            )}
            {notes.map((n) => (
              <p key={n.id}>
                <NotebookPen size={15} /> {stationLabel(n.day)}　{n.back}
              </p>
            ))}
            <button
              className={'btn ' + (chosen.active ? 'secondary' : 'primary')}
              onClick={() => go(letterPath(selected.start))}
            >
              <MailOpen />
              {chosen.active ? '重读来信' : '拆开来信'}
              <ArrowRight />
            </button>
            {missing ? (
              <button className="btn primary" onClick={() => go(adventurePath(stopFor(missing)))}>
                {stationLabel(missing)} {taskLabel(missing)} <ArrowRight />
              </button>
            ) : (
              <p className="good">
                <Stamp size={17} /> {chosen.full ? '已盖到访章' : '回信后就能盖章'}
              </p>
            )}
            {chosen.full && <DutyLink chapter={selected.id} source={day} />}
            <button className="link" onClick={() => go(chosen.handoff.route)}>
              {chosen.handoff.underway
                ? '继续交接'
                : chosen.handoff.completed
                  ? '查看交接单'
                  : '开始交接'}
              <ChevronRight />
            </button>
            <ul className="object-steps">
              {chosen.days.map((d) => (
                <li key={d}>
                  <button onClick={() => go('journal/' + d)}>
                    {all.get(d)?.firstRun ? <Check aria-label="委托已完成" /> : <span />}
                    <small>{String(d).padStart(2, '0')}</small>
                    {stationTitle(d)}
                    <ChevronRight />
                  </button>
                </li>
              ))}
            </ul>
          </article>
        </Modal>
      )}
    </main>
  )
}
