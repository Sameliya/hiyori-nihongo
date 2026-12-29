import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight } from 'lucide-react'
import { useApp } from '../lib/app'
import { formatDue } from '../knowledge/mastery'
import { cards, drill, route, type Send } from './engine'
import type { Assignment } from './schema'
import type { Dispatch } from './types'

type Props = {
  data: Dispatch
  row: Assignment
  send: Send
  blocked: boolean
  notation?: string
}

type Open = { ref: string; turns: number; due: number | null; rev: number; ready: boolean }
const clue = (choice: number | null, hit: boolean) =>
  choice === null ? '看了注释' : hit ? '答对' : '答错'

export function Vocabulary({ data, row, send, blocked, notation }: Props) {
  const { p, go } = useApp()
  const [picked, pick] = useState<number>()
  const [now, tick] = useState(Date.now)
  const title = useRef<HTMLHeadingElement>(null)
  const bank = cards(data)
  const list = bank.map((card) => ({ card, ...drill(p, data, card, now, bank) }))
  function snapshot(ref?: string): Open | undefined {
    const item = list.find((e) => e.card.ref === ref)
    return item
      ? { ref: item.card.ref, turns: item.turns, due: item.due, rev: row.rev, ready: item.ready }
      : undefined
  }
  const [open, setOpen] = useState(() => snapshot(notation))
  const work = list.filter((item) => item.stamp).length
  const needs = list.filter((item) => item.ready && item.due !== null).sort((a, b) => a.due! - b.due!)
  const upcoming = Math.min(...list.flatMap((item) => (item.due && item.due > now ? [item.due] : [])))
  const entry = list.find((item) => item.card.ref === open?.ref)
  const quiz = !!(
    entry &&
    entry.ready &&
    open?.ready &&
    entry.due === open.due &&
    entry.turns === open.turns &&
    row.rev === open.rev
  )
  useEffect(() => {
    if (!Number.isFinite(upcoming)) return
    const timer = window.setTimeout(
      () => tick(Date.now()),
      Math.min(60_000, Math.max(0, upcoming - Date.now() + 1)),
    )
    return () => window.clearTimeout(timer)
  }, [upcoming, now])
  useLayoutEffect(() => {
    if (!open) return
    title.current?.focus({ preventScroll: true })
    title.current?.scrollIntoView({ block: 'start' })
  }, [open, quiz])
  function choose(ref?: string) {
    if (notation && ref && ref !== notation) {
      go(route(data.id, ref))
      return
    }
    tick(Date.now())
    pick(undefined)
    setOpen(snapshot(ref))
  }
  function answer(choice: number | null) {
    if (!open || !quiz) return
    void send({ type: 'practice', ref: open.ref, turns: open.turns, due: open.due, choice }, open.rev)
  }
  const record = entry?.stamp
  const last = record?.latest ?? record?.first
  const confusion = last && !last.hit && last.choice !== null ? entry?.choices[last.choice] : undefined
  const card = entry?.card
  const showLabel = entry?.reverse ? '从释义找回日语' : '选出这处的意思'
  const kind = card?.type === 'word' ? '词语' : '语法'
  return (
    <section className="paper pad stack ed-words">
      <h2 ref={title} tabIndex={-1}>
        {card ? kind + ' · ' + (quiz ? showLabel : '校注') : '稿边词句'}
      </h2>
      {!entry || !card ? (
        <>
          <p className="muted small">
            本稿练过 {work} / {list.length}{' '}
            处。选一处回想，也可以直接看注释。复习时间和旅途中的同一词句共用。
          </p>
          {needs.length > 0 && (
            <button type="button" className="btn secondary" onClick={() => choose(needs[0].card.ref)}>
              回访到期词句 · {needs.length} 处<ChevronRight />
            </button>
          )}
          <ul>
            {list.map((item) => {
              const { card, ready, reverse, due } = item
              const hint = ready ? (due === null ? '试一题' : '到期回访') : '看校注'
              return (
                <li key={card.ref}>
                  <button type="button" data-notation={card.ref} onClick={() => choose(card.ref)}>
                    <span>{card.type === 'word' ? '词' : '句'}</span>
                    {ready && reverse ? <span>{card.meaning}</span> : <span lang="ja">{card.label}</span>}
                    <small>{hint}</small>
                    <ChevronRight aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <>
          {quiz ? (
            <>
              <p className="ed-flash" lang={entry.reverse ? 'zh-CN' : 'ja'}>
                {entry.reverse ? card.meaning : card.label}
              </p>
              {!entry.reverse && card.example && (
                <p className="ed-example" lang="ja">
                  {card.example}
                </p>
              )}
              <div role="group" aria-label="词句选择" className="ed-options">
                {entry.order.map((value, i) => (
                  <button
                    key={value}
                    type="button"
                    disabled={blocked}
                    aria-pressed={picked === value}
                    onClick={() => pick(value)}
                  >
                    <span>{String.fromCharCode(65 + i)}</span>
                    <span lang={entry.reverse ? 'ja' : 'zh-CN'}>
                      {entry.reverse ? entry.choices[value].label : entry.choices[value].meaning}
                    </span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn primary"
                disabled={blocked || picked === undefined}
                onClick={() => {
                  if (picked !== undefined) answer(picked)
                }}
              >
                核对词句
              </button>
              <button type="button" className="link" disabled={blocked} onClick={() => answer(null)}>
                想不起来，看注释
              </button>
            </>
          ) : entry.ready ? (
            <>
              <p>这处的复习时间有变动，请重新打开题目。</p>
              <button
                type="button"
                className="btn primary"
                disabled={blocked}
                onClick={() => choose(card.ref)}
              >
                继续回想
              </button>
            </>
          ) : (
            <>
              {record && (
                <p
                  role="status"
                  className={(record.latest?.hit ?? record.first.hit) ? 'good' : 'warning'}
                >
                  第一次{clue(record.first.choice, record.first.hit)}
                  {record.latest && '，最近一次' + clue(record.latest.choice, record.latest.hit)}
                </p>
              )}
              <p className="ed-flash" lang="ja">
                {card.label}
                {card.reading && <small>　{card.reading}</small>}
              </p>
              <p>{card.meaning}</p>
              {confusion && (
                <p className="muted small">
                  上次选的是
                  {entry.reverse ? (
                    <span>「{confusion.meaning}」</span>
                  ) : (
                    <span lang="ja">「{confusion.label}」</span>
                  )}
                  。
                </p>
              )}
              {card.example && (
                <p className="ed-example" lang="ja">
                  {card.example}
                </p>
              )}
              {entry.due !== null && (
                <p className="small muted">
                  {record ? '下次回访' : '已在别处练过，下次回访'}　{formatDue(entry.due, now)}
                </p>
              )}
              {needs[0] && (
                <button type="button" className="btn secondary" onClick={() => choose(needs[0].card.ref)}>
                  下一处到期词句
                  <ChevronRight />
                </button>
              )}
            </>
          )}
          <button type="button" className="link" disabled={blocked} onClick={() => choose()}>
            <ArrowLeft />
            回到词句
          </button>
        </>
      )}
    </section>
  )
}
