import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronRight } from 'lucide-react'
import { useApp } from '../lib/app'
import { Loading } from '../ui/Loading'
import { knowledgeTypes, type KnowledgeType } from './schema'
import {
  formatDue,
  knowledgePath,
  mastery,
  outcomes,
  sources,
  types,
  lastOutcome,
  searchKnowledge,
} from './mastery'
import { nodeDue } from './schedule'
import { KnowledgeDrill, KnowledgeReceipt, type ReviewResult } from './Drill'
import './knowledge.css'

function useClock() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const timer = window.setInterval(tick, 15000)
    window.addEventListener('focus', tick)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', tick)
    }
  }, [])
  return now
}

const tabs = { weak: '薄弱', stable: '较稳', studied: '已练' }
export function MasteryPanel() {
  const { p, go } = useApp()
  const now = useClock()
  const { all, rows, byType } = useMemo(() => mastery(p, now), [p.knowledge, now])
  const [area, selectArea] = useState<KnowledgeType>()
  const [filter, setFilter] = useState<keyof typeof tabs>()
  const [offset, skip] = useState(0)
  const [query, search] = useState('')
  const stats = area ? byType[area] : all
  const view = filter ?? (stats.weak ? 'weak' : 'studied')
  const matching = rows.filter(
    (r) => (!area || area === r.node.type) && (view === 'studied' || view === r.state),
  )
  const eligible = searchKnowledge(matching, query)
  const offsetNow = offset >= eligible.length ? 0 : offset
  const page = eligible.slice(offsetNow, offsetNow + 4)
  return (
    <section className="knowledge-panel" aria-label="知识点回想">
      <div className="row split wrap">
        <h3>记得怎么样</h3>
        {all.due > 0 && (
          <button className="link" onClick={() => go('today')}>
            今日回想 <ArrowRight size={16} />
          </button>
        )}
      </div>
      {all.studied === 0 ? (
        <p>答过题或翻卡自评后，就能在这里查看每个知识点。</p>
      ) : (
        <>
          <div className="knowledge-areas" aria-label="知识点类别">
            {([undefined, ...knowledgeTypes] as const).map((type) => (
              <button
                key={type ?? 'all'}
                aria-pressed={type === area}
                onClick={() => {
                  search('')
                  selectArea(type)
                  skip(0)
                  setFilter(undefined)
                }}
              >
                {type ? types[type] : '全部'}
              </button>
            ))}
          </div>
          <div className="knowledge-totals">
            {(['studied', 'stable', 'weak'] as const).map((key) => (
              <button
                key={key}
                aria-pressed={view === key}
                onClick={() => {
                  search('')
                  setFilter(key)
                  skip(0)
                }}
              >
                {tabs[key]} <b>{stats[key]}</b>
              </button>
            ))}
          </div>
          {(matching.length > 8 || query) && (
            <input
              className="knowledge-search"
              type="search"
              aria-label="查练习记录"
              placeholder="查词、读音或句型"
              maxLength={100}
              value={query}
              onChange={(event) => {
                search(event.currentTarget.value)
                skip(0)
              }}
            />
          )}
          <div className="knowledge-rows">
            {page.map(({ key, node, due, state }) => (
              <button key={key} className="knowledge-line" onClick={() => go(knowledgePath(key))}>
                <span>
                  <b lang={node.type === 'listening' || node.type === 'reading' ? 'zh-CN' : 'ja'}>
                    {node.label}
                  </b>
                  <small>
                    {types[node.type]} · {sources[node.source]} · {lastOutcome(node)}
                  </small>
                </span>
                <small className={state === 'weak' ? 'is-weak' : undefined}>{formatDue(due, now)}</small>
                <ChevronRight aria-hidden size={16} />
              </button>
            ))}
            {!page.length && (
              <p>
                {query
                  ? '没有找到这条记录。'
                  : view === 'weak'
                    ? '这里暂时没有需要补练的记录。'
                    : view === 'stable'
                      ? '多隔几天，再独立答一次。'
                      : '这个类别还没有作答记录。'}
              </p>
            )}
          </div>
          {eligible.length > 4 && (
            <div className="row split knowledge-nav">
              <button className="link" disabled={!offsetNow} onClick={() => skip(offsetNow - 4)}>
                上一页
              </button>
              <small>
                {Math.floor(offsetNow / 4) + 1} / {Math.ceil(eligible.length / 4)}
              </small>
              <button
                className="link"
                disabled={offsetNow + 4 >= eligible.length}
                onClick={() => skip(offsetNow + 4)}
              >
                下一页
              </button>
            </div>
          )}
          <details>
            <summary>怎样算较稳？</summary>
            <p>
              同一知识点在不同练习里只算一次。相隔至少 24 小时独立答对两次，记忆稳定度达到 7
              天且尚未到期，才算较稳。
            </p>
            <p>
              答错、看提示或自评困难会列入薄弱，独立答对后移出。翻卡自评会调整复习时间，不能代替独立作答。旧档只有评分时，不补算答对次数。
            </p>
          </details>
        </>
      )}
    </section>
  )
}

function unescapeKey(key: string) {
  try {
    return decodeURIComponent(key)
  } catch {
    return ''
  }
}

export function KnowledgePage({ id }: { id: string }) {
  const { p, go, open, assessment } = useApp()
  const now = useClock()
  const key = unescapeKey(id)
  const node = p.knowledge && Object.hasOwn(p.knowledge.nodes, key) ? p.knowledge.nodes[key] : undefined
  const [receipt, report] = useState<ReviewResult>()
  const due = node && nodeDue(node)
  return (
    <div className="today-sheet">
      <nav className="today-nav" aria-label="知识点导航">
        <button onClick={() => open('成长')}>
          <ArrowLeft /> 成长记录
        </button>
        <button onClick={() => go('today')}>
          今日回想 <ArrowRight />
        </button>
      </nav>
      {assessment ? (
        <main className="today-paper stack">
          <h1>先回考场</h1>
          <button className="btn primary" onClick={() => go(assessment.route)}>
            继续作答
          </button>
        </main>
      ) : !node || due == null ? (
        <main className="today-paper stack">
          <h1>没有这条练习记录</h1>
          <button className="btn primary" onClick={() => open('成长')}>
            查看成长记录
          </button>
        </main>
      ) : (
        <>
          <section className="knowledge-proof" aria-label="练习依据">
            <h1>{types[node.type]}回想</h1>
            <p>
              {node.first === 'legacy' ? '首次结果未记录' : '第一次' + outcomes[node.first]} ·{' '}
              {sources[node.source]} · {lastOutcome(node)}
            </p>
            <p>
              独立答对 {node.correct} 次 · 答错 {node.misses} 次 · 借助提示 {node.assisted} 次
            </p>
            {node.streak > 0 && <small>连续 {node.streak} 次独立答对，间隔不足一天时合并计算。</small>}
            <small>
              稳定度 {node.memory.stability.toFixed(1)} 天 ·{' '}
              {due > now ? '下次 ' + formatDue(due, now) : '现在可回想'}
            </small>
          </section>
          {receipt ? (
            <KnowledgeReceipt result={receipt} onContinue={() => open('成长')} />
          ) : due > now ? (
            <main className="today-paper stack">
              <h2>{node.label}</h2>
              <p>下次回想时，再试试能不能自己答出来。</p>
              <button className="btn primary" onClick={() => go('today')}>
                看看今天还有什么
              </button>
            </main>
          ) : (
            <Loading route={knowledgePath(key)}>
              <KnowledgeDrill
                item={{ id: key, reps: node.memory.reps, due: node.memory.due }}
                onResult={report}
              />
            </Loading>
          )}
        </>
      )}
    </div>
  )
}
