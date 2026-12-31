import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronRight, Newspaper } from 'lucide-react'
import { useApp } from '../lib/app'
import { catalog, useDispatch } from '../lib/resources'
import { applyKnowledge } from '../knowledge/engine'
import { Downloads } from '../ui/Downloads'
import { editionPlan, checked, halfway, issues, labels, folio, type Headline } from './lineup'
import { FeatureIndex, PairPage, FeatureLink, ReadingLink } from './Features'
import { change, phase, nextReview, route, cards, type Send } from './engine'
import { Judgment, Quote, Amend, Byline } from './Article'
import { Vocabulary } from './Vocabulary'
import './edition.css'

// One route for all eight issues. Reading the table of contents does not
// fetch individual articles, scripts, distractors or sample recordings.
export function EditionLink() {
  const { p, go } = useApp()
  const menu = catalog?.edition
  if (!menu?.length) return null
  const plan = editionPlan(menu, p.edition)
  return (
    <button type="button" className="edition-link" onClick={() => go('edition')}>
      <Newspaper aria-hidden="true" />
      <span>
        <b>东京编辑部（第二季）</b>
        <small>
          {plan.done ? '已签发 ' + plan.done + '/' + menu.length + ' 篇' : 'N2 到 N1 听读练习'}
        </small>
      </span>
      <ChevronRight aria-hidden="true" />
    </button>
  )
}

export function EditionPage({ id, notation }: { id?: string; notation?: string }) {
  const { assessment, go } = useApp()
  if (assessment)
    return (
      <main className="edition narrow stack">
        <h1>东京编辑部</h1>
        <p>限时作答还在进行，请交卷后再来核稿。</p>
        <button type="button" className="btn primary" onClick={() => go(assessment.route)}>
          继续作答
        </button>
      </main>
    )
  if (!catalog.edition?.length)
    return (
      <main className="edition narrow stack">
        <h1>东京编辑部</h1>
        <p>课件中还没有第二季稿件，请联网更新。</p>
        <button type="button" className="btn primary" onClick={() => go('readiness')}>
          回到 N1 备考记录
        </button>
      </main>
    )
  if (catalog.features?.length) {
    if (id === 'features') return <FeatureIndex />
    const pair = catalog.features.find((f) => 'file-' + f.id === id)
    if (pair) return <PairPage key={id} id={pair.id} />
  }
  const entry = catalog.edition.find((row) => row.id === id)
  if (!entry) return <Index />
  return <AssignmentPage key={route(entry.id, notation)} entry={entry} notation={notation} />
}

function Index() {
  const { p, go } = useApp()
  const plan = editionPlan(catalog.edition, p.edition)
  const [issue, pickIssue] = useState(plan.number)
  const rows = plan.groups[issue]
  const ready = rows.filter((r) => plan.entries[r.id]?.filed !== undefined)
  const assessed = ready.filter((r) => r.mode === 'read' || (plan.entries[r.id]?.heard ?? 0) > 0)
  const straight = assessed.filter((r) => checked(plan.entries[r.id]))
  const note = halfway(issue, rows, plan.entries)
  const [, opening, ending] = issues[issue]
  const closed = rows.length > 0 && ready.length === rows.length
  const stamp = plan.groups.filter(
    (group) => group.length && group.every((item) => plan.entries[item.id]?.filed !== undefined),
  ).length
  const next =
    rows.find((r) => r.id === plan.current?.id) ??
    rows.find((r) => plan.entries[r.id] && plan.entries[r.id].filed === undefined) ??
    rows.find((r) => !plan.entries[r.id])
  const nextItem = nextReview(p, plan.all)
  const [now, tick] = useState(Date.now)
  const deadline = nextItem?.at
  useEffect(() => {
    if (deadline === undefined || deadline <= now) return
    const timer = window.setTimeout(
      () => tick(Date.now()),
      Math.max(1, Math.min(2_147_483_647, deadline - Date.now() + 1)),
    )
    return () => window.clearTimeout(timer)
  }, [deadline, now])
  return (
    <main className="edition narrow stack">
      <nav className="post-nav">
        <button type="button" onClick={() => go('readiness')}>
          <ArrowLeft />
          N1 备考记录
        </button>
        <button type="button" onClick={() => go('trial')}>
          N1 独立短卷
          <ChevronRight />
        </button>
      </nav>
      <header className="ed-mast">
        <p className="eyebrow">第二季　N2 → N1</p>
        <h1>东京编辑部</h1>
        <p className="muted">
          已出刊 {stamp}/{issues.length} 期，已签发 {plan.done}/{plan.all.length} 篇
        </p>
        <progress aria-label="已签发的稿件" value={plan.done} max={plan.all.length || 1} />
      </header>
      <section className="paper pad stack ed-lead">
        <label className="ed-picker">
          <span>本期</span>
          <select aria-label="切换期数" value={issue} onChange={(e) => pickIssue(Number(e.target.value))}>
            {plan.groups.map((group, i) => (
              <option key={i} value={i} disabled={!group.length}>
                第 {i + 1} 期　{issues[i][0]}
              </option>
            ))}
          </select>
        </label>
        <p>{closed ? ending : (note?.text ?? opening)}</p>
        <p className="small muted">
          本期已签发 {ready.length}/{rows.length} 篇
          {assessed.length > 0 && (
            <>
              <br />
              {assessed.some((r) => r.mode === 'listen')
                ? '听力与阅读'
                : '阅读'}首次独立答对并选对引文 {straight.length}/{assessed.length} 篇
            </>
          )}
          {ready.length > assessed.length && (
            <>
              <br />
              另有 {ready.length - assessed.length} 篇听力稿按文字练习完成
            </>
          )}
        </p>
        {note && (
          <button type="button" className="link" onClick={() => go(route(note.id))}>
            回看校样
            <ChevronRight />
          </button>
        )}
        {next ? (
          <button type="button" className="btn primary" onClick={() => go(route(next.id))}>
            {plan.entries[next.id] ? '继续核稿' : '领取下一篇'}
            <ArrowRight />
          </button>
        ) : plan.current ? (
          <button type="button" className="btn primary" onClick={() => pickIssue(plan.number)}>
            查看待核稿件 <ArrowRight />
          </button>
        ) : (
          <button type="button" className="btn primary" onClick={() => go('trial')}>
            试做 N1 独立短卷 <ArrowRight />
          </button>
        )}
      </section>
      {nextItem && nextItem.at <= now && (
        <button type="button" className="ed-review" onClick={() => go(nextItem.path)}>
          <span>复习《{nextItem.title}》的词句</span>
          <ChevronRight />
        </button>
      )}
      <ReadingLink />
      <FeatureLink />
      <section className="paper ed-run">
        <h2>第 {issue + 1} 期稿单</h2>
        <ol>
          {rows.map((entry, i) => {
            const state = plan.entries[entry.id]
            const label =
              state?.filed !== undefined ? '已签发' : state?.first ? '待复核' : state ? '继续' : ''
            return (
              <li key={entry.id}>
                <button type="button" data-dispatch={entry.id} onClick={() => go(route(entry.id))}>
                  <span aria-hidden="true">{state?.filed !== undefined ? <Check /> : folio(i + 1)}</span>
                  <span>
                    {entry.title}
                    <small>
                      {labels[entry.desk]}
                      {'　'}
                      {entry.mode === 'listen' ? (entry.recorded ? '听力' : '听力文字稿') : '阅读'}
                    </small>
                  </span>
                  {label && <small>{label}</small>}
                  <ChevronRight aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ol>
      </section>
      <p className="small muted">
        先作答，再选出原文依据。听力题看稿作答记为使用辅助。签发进度不计入模拟考成绩。
      </p>
    </main>
  )
}

function AssignmentPage({ entry, notation }: { entry: Headline; notation?: string }) {
  const data = useDispatch(entry.id)
  const { p, confirm, go, locked } = useApp()
  const row = p.edition?.entries[entry.id]
  const version = row?.rev ?? 0
  const [notice, tell] = useState('')
  const [busy, wait] = useState(false)
  const saving = useRef(false)
  const current = phase(row)
  const title = useRef<HTMLHeadingElement>(null)
  const plan = editionPlan(catalog.edition, p.edition)
  const group = plan.groups.findIndex((items) => items.some((i) => i.id === entry.id))
  const n = plan.groups[group].findIndex((i) => i.id === entry.id)
  const count = plan.groups[group].filter((item) => plan.entries[item.id]?.filed !== undefined).length
  const note = halfway(group, plan.groups[group], plan.entries)
  const nearby =
    plan.groups[group].slice(n + 1).find((item) => plan.entries[item.id]?.filed === undefined) ??
    plan.groups[group].find((item) => plan.entries[item.id]?.filed === undefined) ??
    plan.current
  const routePath = location.hash
  const direct = current === 'filed' && notation && cards(data).some((card) => card.ref === notation)
  useLayoutEffect(() => {
    if (direct) return
    title.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [current, direct])
  const send: Send = async (action, expected = version) => {
    if (locked || saving.current || location.hash !== routePath) return false
    saving.current = true
    wait(true)
    tell('')
    let done = false
    try {
      const ok = await confirm((draft) => {
        if (draft.created === p.created)
          done = change(
            draft,
            data,
            expected,
            action,
            Date.now(),
            (event) => applyKnowledge(draft, event),
            !!entry.recorded,
          )
      })
      if (!ok) tell('保存失败，请检查设备剩余空间后重试。')
      else if (!done) tell('这份稿件已更新，请按最新进度继续。')
      return ok && done
    } finally {
      saving.current = false
      wait(false)
    }
  }
  const blocked = busy || locked
  const shared = { data, row, send, blocked }
  if (direct && row)
    return (
      <main className="edition narrow stack">
        <nav className="post-nav">
          <button type="button" onClick={() => go('edition')}>
            <ArrowLeft />
            回到编辑部
          </button>
          <button type="button" onClick={() => go(route(data.id))}>
            查看原稿
            <ChevronRight />
          </button>
        </nav>
        <header className="ed-heading">
          <small>第 {group + 1} 期　词句复习</small>
          <h1>{data.title}</h1>
        </header>
        <Vocabulary data={data} row={row} send={send} blocked={blocked} notation={notation} />
        <button type="button" className="btn secondary" onClick={() => go('today')}>
          今日复习
          <ArrowRight />
        </button>
        {notice && (
          <p role="alert" className="warning">
            {notice}
          </p>
        )}
      </main>
    )
  return (
    <main className="edition narrow stack">
      <nav className="post-nav">
        <button type="button" onClick={() => go('edition')}>
          <ArrowLeft />
          回到编辑部
        </button>
        <span>
          第 {group + 1} 期　第 {folio(n + 1)}/{plan.groups[group].length} 篇
        </span>
      </nav>
      <article className="paper stack pad">
        <header className="ed-heading">
          <small>
            {labels[entry.desk]}
            {'　'}
            {current === 'pick'
              ? entry.mode === 'listen'
                ? entry.recorded
                  ? '听力来稿'
                  : '听力文字稿'
                : '阅读来稿'
              : current === 'cite'
                ? '核对引文'
                : current === 'amend'
                  ? '退回修改'
                  : '已签发'}
          </small>
          <h1 ref={title} tabIndex={-1}>
            {data.title}
          </h1>
        </header>
        {current === 'pick' && <Judgment {...shared} entry={entry} />}
        {current === 'cite' && row && <Quote {...shared} row={row} />}
        {current === 'amend' && row && <Amend {...shared} row={row} />}
        {current === 'filed' && row && <Byline data={data} row={row} recorded={!!entry.recorded} />}
        {notice && (
          <p role="alert" className="warning">
            {notice}
          </p>
        )}
      </article>
      {current === 'filed' && row && (
        <>
          {count === 10 && note && (
            <section className="paper pad stack ed-published">
              <h2>第 {group + 1} 期校样过半</h2>
              <p>{note.text}</p>
              {note.id !== entry.id && (
                <button type="button" className="link" onClick={() => go(route(note.id))}>
                  回看校样
                  <ChevronRight />
                </button>
              )}
            </section>
          )}
          {count === plan.groups[group].length && (
            <section className="paper pad stack ed-published">
              <h2>第 {group + 1} 期已付印</h2>
              <p>{issues[group][2]}</p>
            </section>
          )}
          {nearby ? (
            <button type="button" className="btn primary" onClick={() => go(route(nearby.id))}>
              下一篇《{nearby.title}》
              <ArrowRight />
            </button>
          ) : (
            <button type="button" className="btn primary" onClick={() => go('readiness')}>
              查看 N1 备考记录
              <ArrowRight />
            </button>
          )}
          <Vocabulary data={data} row={row} send={send} blocked={blocked} />
        </>
      )}
      {entry.download && (
        <Downloads
          day={100}
          compact
          extra={{
            file: entry.download,
            action: entry.mode === 'listen' && entry.recorded ? '保存本稿和录音' : '保存本稿',
            done: '稿件已保存',
          }}
        />
      )}
    </main>
  )
}
