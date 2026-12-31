import { readRecord } from '../lib/domains'
import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight, Headphones, Route } from 'lucide-react'
import { useApp } from '../lib/app'
import { DutyLink, DutyTally, useShifts } from '../duty/Book'
import { TopicReport } from './TopicReport'
import { benchmark, focusPath } from './benchmarks'
import { formName } from '../lib/editions'
import { catalog } from '../lib/resources'
import { repairPath } from '../trial/repair'
import { inventory, casePath } from '../typecase/case'
import { readingOrder, issuePath } from '../press/desk'
import { recalls } from '../adventure/memory'
import { officeKey, readOffice, dueAt } from '../postoffice/game'
import { overview, remedialPath, sourceOf } from './progress'
import './study.css'

const chart = ['词汇', '语法', '阅读', '听力']
const totals = [25, 20, 26, 30]
const format = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long' })

import { EditionLink } from '../edition'
export function Readiness() {
  const { p, go, open } = useApp()
  const duties = useShifts()
  const data = useMemo(() => overview(p, catalog.trials), [p])
  const {
    trials,
    exam,
    primary,
    independent,
    shortHits,
    shortCount,
    unseen,
    recorded,
    toReview,
    clean,
    recommendation: pick,
  } = data
  const comparison = useMemo(() => benchmark(recorded, catalog.tests), [recorded])
  const focus = comparison.pending[0]
  const next =
    focus && pick.route?.startsWith('revisit/')
      ? {
          why:
            focus.affected > 1
              ? focus.affected + ' 套卷在这类题失分'
              : '这类题还剩 ' + focus.review.length + ' 道',
          title: '练习' + focus.name + '（' + focus.skill + '）',
          route: focusPath(focus.review[0]),
          issue: undefined,
        }
      : pick
  const [selected, choose] = useState('')
  const filtered = selected ? toReview.filter((i) => i.skill === selected) : toReview
  const type = useMemo(() => inventory(p, catalog.cabinets), [p.drafts, p.domains])
  const returnTray = type.due[0]
  const press = useMemo(() => readingOrder(p), [p.drafts, p.domains])
  const { delayed, pending } = useMemo(() => recalls(p), [p])
  const words = useMemo(() => {
    let checked = 0,
      right = 0,
      due = 0,
      first = 0
    for (let i = 1; i <= 100; i++) {
      const storage = readRecord(p, officeKey(i))
      if (!storage) continue
      const office = readOffice(storage)
      if (!office) continue
      for (const [id, v] of Object.entries(office.ledger)) {
        if (v.checkedAt != null) {
          checked++
          right += Number(!!v.lastHit)
        }
        if (dueAt(v, p, id) <= Date.now()) {
          due++
          first ||= i
        }
      }
    }
    return { checked, right, first, due }
  }, [p])
  return (
    <main className="study-log narrow stack">
      <nav className="post-nav">
        <button onClick={() => go('exam')}>
          <ArrowLeft />
          全部试卷
        </button>
        <button onClick={() => go('journal')}>
          <BookOpen />
          回到手帐
        </button>
      </nav>
      <header>
        <h1>N1 备考记录</h1>
        <p>首次成绩、订正和重练分别记录。</p>
        <small>邮戳和签发稿数只反映学习进度。考前可用没做过的整卷检验各项表现。</small>
      </header>
      <EditionLink />
      <section className="next-practice stack">
        <h2>
          <Route />
          下一步
        </h2>
        <p>{next.why}</p>
        <button
          className="btn primary"
          onClick={() => (next.issue ? open('错题', next.issue) : go(next.route!))}
        >
          {next.title}
          <ArrowRight />
        </button>
      </section>
      <TopicReport result={comparison} />
      {duties.rows.some((row) => !!row.record || row.sent) && (
        <section className="study-page stack">
          <DutyTally book={duties} />
          <DutyLink showAll />
        </section>
      )}
      <section className="study-page stack">
        <h2 className="wash-title">
          短卷（{shortCount}/{trials.length} 套）
        </h2>
        {shortCount > 0 ? (
          <div className="trial-sums">
            {['语言知识', '阅读', '独立听答'].map((s, i) => (
              <div key={s}>
                <small>{s}</small>
                <strong>
                  {shortHits[i]}/{[8, 6, 6][i] * shortCount}
                </strong>
                <progress aria-label={'短卷' + s} value={shortHits[i]} max={[8, 6, 6][i] * shortCount} />
              </div>
            ))}
          </div>
        ) : (
          <p>每套 20 题。独立听答只统计听一遍、没看原文就答对的题。</p>
        )}
        {trials
          .filter((t) => t.repair && t.repair.total > 0)
          .map((t) => (
            <button
              className="study-task"
              key={t.id}
              onClick={() =>
                go(
                  t.run?.current.phase === 'result' && t.repair!.pending
                    ? repairPath(t.id)
                    : 'trial/' + t.id,
                )
              }
            >
              <span>{t.name}</span>
              <small>
                已订正 {t.repair!.fixed}/{t.repair!.total} 题
              </small>
              <ChevronRight />
            </button>
          ))}
        <button className="link" onClick={() => go('trial')}>
          选择短卷 <ChevronRight />
        </button>
      </section>
      <section className="study-page stack">
        <h2 className="wash-title">
          整卷（{clean.length}/{exam.length} 套）
        </h2>
        <p>
          {unseen.length ? '还有 ' + unseen.length + ' 套未做。' : '三套卷都已开始作答。'}
          {recorded.length
            ? '首次限时记录完整的有 ' + recorded.length + ' 套。'
            : '暂无完整的首次限时记录。'}
        </p>
        <p className="small muted">
          首次作答时选择限时模式、答齐全卷并完整播放每段录音，才算记录完整。听力只统计完整播放且答对的题。
        </p>
        {exam.map((e) => {
          const a = e.first?.sitting
          const parts = [
            { name: '语言知识', hits: e.hits[0] + e.hits[1], total: totals[0] + totals[1] },
            { name: '读解', hits: e.hits[2], total: totals[2] },
            { name: '听解', hits: e.hits[3], total: totals[3] },
          ]
          return (
            <article className="study-paper" key={e.id}>
              <div className="row split wrap">
                <strong>{formName(e.id)}</strong>
                <small>
                  {!a
                    ? e.active
                      ? '作答中'
                      : e.damaged
                        ? '首次记录不全'
                        : '未做'
                    : e.complete
                      ? '首次作答（限时记录完整）'
                      : a.timed
                        ? '首次作答（限时记录不全）'
                        : '首次作答（自由练习）'}
                </small>
              </div>
              {e.damaged && <p>首次答卷的题号或答案无法核对。原记录已保留，重做不会覆盖。</p>}
              {e.first && (
                <>
                  <p>
                    {format.format(e.first.at)}　已答 {e.marks}/101 题
                  </p>
                  <p>听解完整播放 {e.count}/30 题</p>
                  <div className="study-parts">
                    {parts.map((part) => (
                      <div key={part.name}>
                        <span>{part.name}</span>
                        <b>
                          {part.hits}/{part.total}
                        </b>
                      </div>
                    ))}
                  </div>
                  {e.todo.length ? (
                    <button className="study-task" onClick={() => go(remedialPath(e.id, e.todo[0]))}>
                      <span>考后练习（剩 {e.todo.length} 题）</span>
                      <ChevronRight />
                    </button>
                  ) : e.misses.length > 0 ? (
                    <span className="good">
                      <Check size={16} /> 考后练习已完成
                    </span>
                  ) : null}
                  <button className="link" onClick={() => go('result/' + e.id + '/' + e.first!.at)}>
                    查看首次答卷 <ChevronRight />
                  </button>
                </>
              )}
              <button className="link" onClick={() => go('exam/' + e.id)}>
                {e.active ? '继续作答' : e.first ? '查看成绩或重练' : '查看试卷'}
                <ArrowRight />
              </button>
            </article>
          )
        })}
        {recorded.length > 0 && (
          <div className="independent-total">
            <h3>首次限时成绩（{recorded.length} 套）</h3>
            <p>
              {recorded.map((e) => formName(e.id)).join('、')}
              。以下为各项答对题数。
            </p>
            <div className="study-categories">
              {chart.map((s, i) => (
                <div key={s}>
                  <span>
                    {s}　{independent[i]}/{totals[i] * recorded.length}
                  </span>
                  <progress
                    aria-label={'首次完整限时作答，' + s}
                    value={independent[i]}
                    max={totals[i] * recorded.length}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
        <small>正式考试的计分方式不同，不能用答对题数推算合格概率。</small>
      </section>
      {clean.length > 0 && (
        <section className="study-page stack">
          <h2 className="wash-title">分项错题</h2>
          <p>
            统计所有首次答卷，包括自由练习和未答完的试卷。未答题计入总题数，听力只统计完整播放且答对的题。
          </p>
          <div className="study-categories">
            {chart.map((s, i) => (
              <button
                key={s}
                aria-pressed={selected === s}
                onClick={() => choose(selected === s ? '' : s)}
              >
                <span>
                  {s}　{primary[i]}/{totals[i] * clean.length}
                </span>
                <small>{toReview.filter((t) => t.skill === s).length} 题待订正</small>
              </button>
            ))}
          </div>
          {filtered.slice(0, 3).map((m) => (
            <button key={m.id} className="study-task" onClick={() => open('错题', m.id)}>
              <span>
                {sourceOf(m)?.label} 第 {sourceOf(m)?.question} 题
              </span>
              <small>{m.skill}</small>
              <ChevronRight />
            </button>
          ))}
          {!filtered.length && <small>暂无待订正的题</small>}
          <button className="link" onClick={() => open('错题')}>
            查看全部错题 <ChevronRight />
          </button>
        </section>
      )}
      <section className="study-page stack">
        <h2 className="wash-title">隔日复习</h2>
        <p>这里汇总各级旅途练习的回访成绩。</p>
        <button className="study-task" onClick={() => go('recall')}>
          <span>
            回访新题{'　'}
            {delayed.length
              ? delayed.filter((s) => s.firstHit).length + '/' + delayed.length
              : '暂无记录'}
          </span>
          <small>{pending.length} 站可练</small>
          <ChevronRight />
        </button>
        <button
          className="study-task"
          onClick={() => go(words.first ? 'office/' + words.first : 'office')}
        >
          <span>隔日写词　{words.checked ? words.right + '/' + words.checked : '暂无记录'}</span>
          <small>{words.due} 词到期</small>
          <ChevronRight />
        </button>
        <button
          className="study-task"
          onClick={() => go(press.due.length ? issuePath(press.due[0].day) + '/reply' : 'press')}
        >
          <span>
            小报回信　{press.freshCount ? press.freshHits + '/' + press.freshCount : '暂无记录'}
          </span>
          <small>
            {press.due.length ? press.due.length + ' 期有回信' : '已出刊 ' + press.printed + '/40'}
          </small>
          <ChevronRight />
        </button>
        <button
          className="study-task"
          onClick={() => go(returnTray ? casePath(returnTray.day, returnTray.index) : 'typecase')}
        >
          <span>活字读音　{type.read ? type.retained + '/' + type.read : '暂无记录'}</span>
          <small>{type.due.length ? type.due.length + ' 盘可写' : '已排 ' + type.cast + ' 字'}</small>
          <ChevronRight />
        </button>
        <button className="link" onClick={() => go('advanced')}>
          <Headphones /> N1 词汇加练 <ArrowRight />
        </button>
      </section>
    </main>
  )
}
