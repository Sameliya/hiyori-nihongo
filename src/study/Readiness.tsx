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
const format = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' })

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
              ? '有 ' + focus.affected + ' 套完整首卷都错过这类题。先读证据，再核对当时的判断。'
              : '首卷里这类题还有 ' + focus.review.length + ' 道待处理。每次至多练三道。',
          title: focus.skill + ' · 练' + focus.name,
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
        <p>新题看第一次交卷。之后的订正与重练，单独记录。</p>
        <small>旅行邮戳和编辑部签发数记录学习进度。考前请再用未做过的整卷检查各项表现。</small>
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
          短卷 · {shortCount} / {trials.length} 套
        </h2>
        {shortCount > 0 ? (
          <div className="trial-sums">
            {['语言知识', '阅读', '独立听答'].map((s, i) => (
              <div key={s}>
                <small>{s}</small>
                <strong>
                  {shortHits[i]} / {[8, 6, 6][i] * shortCount}
                </strong>
                <progress aria-label={'短卷' + s} value={shortHits[i]} max={[8, 6, 6][i] * shortCount} />
              </div>
            ))}
          </div>
        ) : (
          <p>每套 20 题。听力单独看没有重听、没看文字稿就答对的题数。</p>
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
                已订正 {t.repair!.fixed} / {t.repair!.total}
              </small>
              <ChevronRight />
            </button>
          ))}
        <button className="link" onClick={() => go('trial')}>
          挑一套短卷 <ChevronRight />
        </button>
      </section>
      <section className="study-page stack">
        <h2 className="wash-title">
          整卷 · {clean.length} / {exam.length} 套
        </h2>
        <p>
          {unseen.length ? '还有 ' + unseen.length + ' 套没做过。' : '三套材料都已经见过。'}
          {recorded.length
            ? '其中 ' + recorded.length + ' 套首卷有完整限时记录。'
            : '还没有完整的首卷限时记录。'}
        </p>
        <p className="small muted">
          第一次就限时作答、全卷没有留空且每段听力都有播放记录，才会标为「完整限时」。这里的听力只统计完整播放且答对的题。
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
                        ? '首卷记录不完整'
                        : '新材料'
                    : e.complete
                      ? '首卷 · 完整限时'
                      : a.timed
                        ? '首卷 · 限时记录不全'
                        : '首卷 · 自由练习'}
                </small>
              </div>
              {e.damaged && <p>这份首卷的题号或答案无法核对。原记录仍保留，重做也不会替换首卷。</p>}
              {e.first && (
                <>
                  <p>
                    {format.format(e.first.at)}　答了 {e.marks} / 101 题
                  </p>
                  <p>记录到完整播放 {e.count} / 30 题</p>
                  <div className="study-parts">
                    {parts.map((part) => (
                      <div key={part.name}>
                        <span>{part.name}</span>
                        <b>
                          {part.hits} / {part.total}
                        </b>
                      </div>
                    ))}
                  </div>
                  {e.todo.length ? (
                    <button className="study-task" onClick={() => go(remedialPath(e.id, e.todo[0]))}>
                      <span>考后练习 · {e.todo.length} 道待处理</span>
                      <ChevronRight />
                    </button>
                  ) : e.misses.length > 0 ? (
                    <span className="good">
                      <Check size={16} /> 这套的考后练习已做完
                    </span>
                  ) : null}
                  <button className="link" onClick={() => go('result/' + e.id + '/' + e.first!.at)}>
                    看首次答卷 <ChevronRight />
                  </button>
                </>
              )}
              <button className="link" onClick={() => go('exam/' + e.id)}>
                {e.active ? '继续作答' : e.first ? '历次成绩与重练' : '查看试卷说明'}
                <ArrowRight />
              </button>
            </article>
          )
        })}
        {recorded.length > 0 && (
          <div className="independent-total">
            <h3>完整限时首卷 · {recorded.length} 套</h3>
            <p>
              {recorded.map((e) => formName(e.id)).join('、')}
              。只统计第一次交卷就满足限时、全答和播放条件的试卷。
            </p>
            <div className="study-categories">
              {chart.map((s, i) => (
                <div key={s}>
                  <span>
                    {s}　{independent[i]} / {totals[i] * recorded.length}
                  </span>
                  <progress
                    aria-label={'完整限时首卷' + s}
                    value={independent[i]}
                    max={totals[i] * recorded.length}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
        <small>这里统计练习题数。正式考试采用尺度得分，无法从本页换算合格概率。</small>
      </section>
      {clean.length > 0 && (
        <section className="study-page stack">
          <h2 className="wash-title">哪类题还要练？</h2>
          <p>
            以下是全部首卷练习，含自由模式和未答完的试卷。未答仍计入总题数，听力只统计完整播放后答对的题。
          </p>
          <div className="study-categories">
            {chart.map((s, i) => (
              <button
                key={s}
                aria-pressed={selected === s}
                onClick={() => choose(selected === s ? '' : s)}
              >
                <span>
                  {s} · {primary[i]} / {totals[i] * clean.length}
                </span>
                <small>{toReview.filter((t) => t.skill === s).length} 道未订正</small>
              </button>
            ))}
          </div>
          {filtered.slice(0, 3).map((m) => (
            <button key={m.id} className="study-task" onClick={() => open('错题', m.id)}>
              <span>
                {sourceOf(m)?.label} · 第 {sourceOf(m)?.question} 题
              </span>
              <small>{m.skill}</small>
              <ChevronRight />
            </button>
          ))}
          {!filtered.length && <small>这一栏没有待订正的题。</small>}
          <button className="link" onClick={() => open('错题')}>
            全部错题 <ChevronRight />
          </button>
        </section>
      )}
      <section className="study-page stack">
        <h2 className="wash-title">隔一阵还记得吗？</h2>
        <p>这部分含各级旅途练习，单独看记忆。</p>
        <button className="study-task" onClick={() => go('recall')}>
          <span>
            回访新题　
            {delayed.length
              ? delayed.filter((s) => s.firstHit).length + ' / ' + delayed.length
              : '尚无隔天记录'}
          </span>
          <small>{pending.length} 站可练</small>
          <ChevronRight />
        </button>
        <button
          className="study-task"
          onClick={() => go(words.first ? 'office/' + words.first : 'office')}
        >
          <span>隔日写词　{words.checked ? words.right + ' / ' + words.checked : '尚无隔天记录'}</span>
          <small>{words.due} 词到期</small>
          <ChevronRight />
        </button>
        <button
          className="study-task"
          onClick={() => go(press.due.length ? issuePath(press.due[0].day) + '/reply' : 'press')}
        >
          <span>
            小报回信　{press.freshCount ? press.freshHits + ' / ' + press.freshCount : '尚无隔天记录'}
          </span>
          <small>
            {press.due.length ? press.due.length + ' 期有回信' : '已出刊 ' + press.printed + ' / 40'}
          </small>
          <ChevronRight />
        </button>
        <button
          className="study-task"
          onClick={() => go(returnTray ? casePath(returnTray.day, returnTray.index) : 'typecase')}
        >
          <span>活字读音　{type.read ? type.retained + ' / ' + type.read : '尚无隔天记录'}</span>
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
