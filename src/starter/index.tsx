import { ArrowLeft, ArrowRight, Check, ChevronRight, TicketCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CastFace } from '../cast/CastFace'
import { kanaByGlyph } from '../data/kana'
import { dayPath, useApp } from '../lib/app'
import { stop } from '../lib/voice'
import { stationLabel as station } from '../station/terminology'
import { AudioButton } from '../ui/AudioButton'
import { changeStarter, counts, snapshot, starterDone, type StarterAction } from './engine'
import { label, task, tickets } from './itinerary'
import type { StarterLane } from './schema'
import './starter.css'

export function KanaTrail({ day }: { day: number }) {
  const { p, go } = useApp()
  if (day < 1 || day > 10 || p.onboarding !== 'zero' || !starterDone(p)) return null
  const lane = p.starter?.[day]
  const unit = lane?.completed.length ?? 0
  const next = tickets[day]?.[unit]
  if (!next) return null
  return (
    <button className="starter-trail" type="button" onClick={() => go('starter/' + day)}>
      <span lang="ja">{next.glyphs[0]}</span>
      <span>
        <b>{next.title}</b>
        <small>
          {lane?.turn ? '继续练习' : '选学假名'}（{next.glyphs.length} 个）
        </small>
      </span>
      <ChevronRight aria-hidden />
    </button>
  )
}

type Exercise = ReturnType<typeof task>
type Controls = { send: (action: StarterAction) => void; disabled: boolean }
function Learn({ exercise, send, disabled }: { exercise: Exercise } & Controls) {
  const { p } = useApp()
  const [chosen, select] = useState(0)
  const { ticket } = exercise
  const word = ticket.kind === 'spell'
  const entry = kanaByGlyph.get(ticket.glyphs[chosen])!
  const hint = entry.group === '浊音' || entry.group === '半浊音' ? entry.tip : entry.mouth
  return (
    <>
      <div className="starter-study" role="group" aria-label={word ? '按顺序认读' : '选假名看发音方法'}>
        {ticket.glyphs.map((glyph, i) => (
          <button
            type="button"
            key={glyph}
            aria-pressed={i === chosen}
            onClick={() => {
              stop()
              select(i)
            }}
          >
            <b lang="ja">{glyph}</b>
            <small>{kanaByGlyph.get(glyph)!.romaji}</small>
          </button>
        ))}
      </div>
      <div className="starter-tip">
        <AudioButton icon text={entry.sound} speed={p.speed} label={'听「' + entry.sound + '」'} />
        <p aria-live="polite">
          <strong lang="ja">{entry.glyph}</strong>　{hint}
        </p>
      </div>
      <button
        type="button"
        className="btn primary"
        disabled={disabled}
        onClick={() => send({ type: 'begin' })}
      >
        {word ? '拼一拼' : '遮住读音，认一认'}
        <ArrowRight aria-hidden />
      </button>
    </>
  )
}

function Test({
  exercise,
  turn,
  send,
  disabled,
}: { exercise: Exercise; turn: NonNullable<StarterLane['turn']> } & Controls) {
  const { answers, choices, ticket } = exercise
  const word = ticket.kind === 'spell'
  const { at } = turn
  const last = turn.wrong.at(-1)
  const current = answers[at]
  const previous = answers[at - 1]
  const cue = label(current)
  const subtitle = word ? '第 ' + (at + 1) + ' 拍，选出 ' + cue : '这个音对应哪个假名？'
  return (
    <>
      <div aria-live="polite" aria-atomic="true" className="starter-target">
        {word ? (
          <div className="starter-name" role="group" aria-label="拼写进度">
            {answers.map((g, i) => (
              <span key={i} aria-current={i === at ? 'step' : undefined}>
                <strong lang="ja">{i < at ? g : ''}</strong>
                <small>{label(g)}</small>
              </span>
            ))}
          </div>
        ) : (
          <strong className={cue.length > 4 ? 'long-cue' : ''}>{cue}</strong>
        )}
        <p id="starter-prompt">{subtitle}</p>
      </div>
      <div className="starter-picks" role="group" aria-labelledby="starter-prompt">
        {choices.map((g) => (
          <button
            type="button"
            lang="ja"
            key={g}
            disabled={disabled || turn.wrong.includes(g)}
            onClick={() => send({ type: 'pick', glyph: g })}
          >
            {g}
          </button>
        ))}
      </div>
      <div className="starter-note" role="status" data-missed={!!last}>
        {last ? (
          <span>
            「<span lang="ja">{last}</span>」读 {label(last)}。{cue} 对应「
            <span lang="ja">{current}</span>」，再选一次。
          </span>
        ) : previous ? (
          <span>
            <Check aria-hidden /> <span lang="ja">{previous}</span>　{label(previous)}
            {turn.misses.includes(previous) ? '（已订正）' : ''}
          </span>
        ) : word ? (
          '按读音依次点选假名'
        ) : (
          '选对后进入下一题'
        )}
      </div>
    </>
  )
}

function Finish({ day, lane }: { day: number; lane: StarterLane }) {
  const { go } = useApp()
  const { read, corrected } = counts(day, lane)
  const spellings = tickets[0].filter((t) => t.kind === 'spell')
  return (
    <>
      <div className="starter-end">
        {!day && (
          <div className="starter-stubs" lang="ja">
            {spellings.map((item) => (
              <span key={item.title}>{item.glyphs.join('')}</span>
            ))}
          </div>
        )}
        <p>
          {read
            ? '独立认出 ' + read + ' 个假名' + (corrected ? '，订正 ' + corrected + ' 个' : '') + '。'
            : '已订正 ' + corrected + ' 个假名，复习时再认一次。'}
        </p>
        {!day && <p>下一站，学用日语介绍自己。</p>}
      </div>
      <button
        className="btn primary"
        type="button"
        onClick={() => go(day ? 'journal/' + day : dayPath(1))}
      >
        {day ? '回到' + station(day) : '去' + station(1)}
        <ArrowRight aria-hidden />
      </button>
    </>
  )
}

export function Starter({ day }: { day: number }) {
  const { p, go, confirm, locked, assessment } = useApp()
  const [busy, wait] = useState(false)
  const [notice, warn] = useState('')
  const pending = useRef(false)
  const tap = useRef<{ time: number; glyph: string; unit: number; revision: number } | undefined>(
    undefined,
  )
  const head = useRef<HTMLHeadingElement>(null)
  const lane = p.starter?.[day]
  const unit = lane?.completed.length ?? 0
  const total = tickets[day]?.length
  const turn = lane?.turn
  const exercise =
    total && unit < total ? task(day, unit, lane?.seed ?? p.created % 0x80000000) : undefined
  const spell = exercise?.ticket.kind === 'spell'
  const title = !exercise
    ? day
      ? '本站假名已练完'
      : '入门练习完成'
    : turn && !spell
      ? '看读音选假名'
      : exercise.ticket.title
  const heading = day ? station(day) + '（选学假名）' : '五十音入门'
  const missed = lane?.completed.at(-1)?.length
  const back = () => go(day ? 'journal/' + day : 'journal')
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    head.current?.focus({ preventScroll: true })
    return stop
  }, [day, unit, !!turn])
  const disabled = busy || locked || !!assessment
  async function send(action: StarterAction) {
    if (pending.current || disabled) return
    const expected = snapshot(p, day)
    if (action.type === 'pick') {
      const recent = tap.current
      const time = performance.now()
      // Adjacent targets are distinct. A second tap on the same button just
      // after a successful choice must not count as a miss on the next glyph.
      if (
        recent &&
        recent.glyph === action.glyph &&
        recent.unit === unit &&
        expected.rev === recent.revision + 1 &&
        time - recent.time < 350
      )
        return
      tap.current = { time, glyph: action.glyph, unit, revision: expected.rev }
    } else tap.current = undefined
    pending.current = true
    wait(true)
    warn('')
    stop()
    try {
      let accepted = false
      const saved = await confirm((draft) => {
        accepted = changeStarter(draft, expected, action)
      })
      if (!saved) warn('保存失败，请重试。')
      else if (!accepted) warn('另一页已更新进度，请从当前题目继续。')
    } finally {
      pending.current = false
      wait(false)
    }
  }
  if (!total)
    return (
      <button className="btn secondary" onClick={back}>
        回到手帐
      </button>
    )
  return (
    <main className="starter-page narrow">
      <nav className="starter-nav" aria-label="假名路线">
        <button className="link" type="button" onClick={back}>
          <ArrowLeft aria-hidden />
          回到手帐
        </button>
        <button className="link" type="button" onClick={() => go('kana')}>
          五十音全表
          <ChevronRight aria-hidden />
        </button>
      </nav>
      <section className="starter-ticket" data-mode={!exercise ? 'complete' : turn ? 'test' : 'learn'}>
        <header>
          <CastFace
            actor={spell ? (unit === 3 ? 'tanaka' : 'rin') : 'haru'}
            mood={!exercise ? 'happy' : turn?.wrong.length ? 'worry' : turn ? 'listen' : 'normal'}
            size={64}
          />
          <div>
            <p className="eyebrow">{heading}</p>
            <h1 ref={head} tabIndex={-1}>
              {title}
            </h1>
          </div>
        </header>
        <div className="starter-meter">
          <progress aria-label="已完成的组数" value={unit} max={total} />
          <small>
            {exercise ? (
              '第 ' + (unit + 1) + '/' + total + ' 组'
            ) : (
              <>
                <TicketCheck aria-hidden /> 已完成
              </>
            )}
          </small>
        </div>
        {exercise && !turn && <p className="starter-intro">{exercise.ticket.intro}</p>}
        {exercise && turn && (
          <p className="starter-intro">
            {spell ? '每格填一拍' : '第 ' + (turn.at + 1) + '/' + exercise.answers.length + ' 题'}
          </p>
        )}
        <div className="starter-seam" aria-hidden="true" />
        {assessment ? (
          <button type="button" className="btn secondary" onClick={() => go(assessment.route)}>
            返回试卷
          </button>
        ) : !exercise && lane ? (
          <Finish day={day} lane={lane} />
        ) : exercise && turn ? (
          <Test exercise={exercise} turn={turn} send={send} disabled={disabled} />
        ) : exercise ? (
          <Learn key={day + '-' + unit} exercise={exercise} send={send} disabled={disabled} />
        ) : null}
        {notice && (
          <p role="status" className="warning">
            {notice}
          </p>
        )}
      </section>
      {!turn && exercise && unit > 0 && (
        <div className="starter-continuation">
          <p>
            <Check aria-hidden />
            {tickets[day][unit - 1].kind === 'spell'
              ? '拼好「' + tickets[day][unit - 1].glyphs.join('') + '」'
              : '上一组已完成'}
            {missed ? '（订正 ' + missed + ' 处）' : ''}
          </p>
          {!!day && (
            <button className="link" type="button" onClick={back}>
              回到{station(day)} <ArrowRight aria-hidden />
            </button>
          )}
        </div>
      )}
    </main>
  )
}
