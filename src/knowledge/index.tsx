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
    <section className="knowledge-panel" aria-label="知识点复习">
      <div className="row split wrap">
        <h3>掌握情况</h3>
        {all.due > 0 && (
          <button className="link" onClick={() => go('today')}>
            今日复习 <ArrowRight size={16} />
          </button>
        )}
      </div>
      <p className="knowledge-summary">
        掌握较稳的有 {byType.word.stable} 个词、{byType.grammar.stable} 项语法
      </p>
      {all.studied === 0 ? (
        <p>答题或翻卡自评后，可查看各项记录。</p>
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
              aria-label="搜索练习记录"
              placeholder="搜词语、读音或句型"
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
                    {node.label.replace(' · ', '　')}
                  </b>
                  <small>
                    {types[node.type]}（{sources[node.source]}），{lastOutcome(node)}
                  </small>
                </span>
                <small className={state === 'weak' ? 'is-weak' : undefined}>{formatDue(due, now)}</small>
                <ChevronRight aria-hidden size={16} />
              </button>
            ))}
            {!page.length && (
              <p>
                {query
                  ? '没有找到匹配的记录。'
                  : view === 'weak'
                    ? '暂时没有薄弱项。'
                    : view === 'stable'
                      ? '暂时没有达到「较稳」的项目。'
                      : '这一类还没有练习记录。'}
              </p>
            )}
          </div>
          {eligible.length > 4 && (
            <div className="row split knowledge-nav">
              <button className="link" disabled={!offsetNow} onClick={() => skip(offsetNow - 4)}>
                上一页
              </button>
              <small>
                第 {Math.floor(offsetNow / 4) + 1}/{Math.ceil(eligible.length / 4)} 页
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
            <summary>怎样算「较稳」</summary>
            <p>
              同一个知识点只算一次。两次独立答对至少相隔 24 小时，记忆稳定度达到 7
              天且还没到复习时间，才算「较稳」。
            </p>
            <p>
              答错、看过提示或自评「困难」的项目会列入「薄弱」，独立答对后移出。翻卡自评只调整复习时间。旧存档只有自评时，不计答对次数。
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
          <ArrowLeft /> 学习记录
        </button>
        <button onClick={() => go('today')}>
          今日复习 <ArrowRight />
        </button>
      </nav>
      {assessment ? (
        <main className="today-paper stack">
          <h1>有未完成的试卷</h1>
          <button className="btn primary" onClick={() => go(assessment.route)}>
            继续作答
          </button>
        </main>
      ) : !node || due == null ? (
        <main className="today-paper stack">
          <h1>未找到练习记录</h1>
          <button className="btn primary" onClick={() => open('成长')}>
            查看学习记录
          </button>
        </main>
      ) : (
        <>
          <section className="knowledge-proof" aria-label="练习记录">
            <h1>{types[node.type]}复习</h1>
            <p>
              {node.first === 'legacy' ? '未记录首次结果' : '首次' + outcomes[node.first]}，最近
              {lastOutcome(node)}（{sources[node.source]}）
            </p>
            <p>
              独立答对 {node.correct} 次，答错 {node.misses} 次，用提示 {node.assisted} 次
            </p>
            {node.streak > 0 && <small>连续独立答对 {node.streak} 次，间隔不足 24 小时只算一次。</small>}
            <small>
              稳定度 {node.memory.stability.toFixed(1)} 天，
              {due > now ? '下次复习 ' + formatDue(due, now) : '现在可复习'}
            </small>
          </section>
          {receipt ? (
            <KnowledgeReceipt result={receipt} onContinue={() => open('成长')} />
          ) : due > now ? (
            <main className="today-paper stack">
              <h2>{node.label.replace(' · ', '　')}</h2>
              <p>还没到复习时间。</p>
              <button className="btn primary" onClick={() => go('today')}>
                回到今日复习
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
