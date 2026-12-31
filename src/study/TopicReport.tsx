import { ArrowRight, ChevronRight } from 'lucide-react'
import { useApp } from '../lib/app'
import { formName } from '../lib/editions'
import { benchmark, focusPath, adviceFor } from './benchmarks'
export function TopicReport({ result }: { result: ReturnType<typeof benchmark> }) {
  const { go } = useApp()
  const { pair, pending, all } = result
  const repeated = all.filter((c) => c.affected >= 2)
  if (!result.latest) return null
  return (
    <section className="study-page score-diary stack">
      {pair && (
        <>
          <h2 className="wash-title">首次限时成绩对比</h2>
          <p>前一套交卷到后一套开考，至少相隔 24 小时。表中比较各项答对题数。</p>
          <table>
            <caption className="journal-sr">整卷分项答对数</caption>
            <thead>
              <tr>
                <th scope="col">分项</th>
                <th scope="col">{formName(pair.earlier.id)}</th>
                <th scope="col">{formName(pair.latest.id)}</th>
                <th scope="col">变化</th>
              </tr>
            </thead>
            <tbody>
              {['词汇', '语法', '阅读', '听力'].map((name, i) => {
                const a = pair.earlier.hits[i],
                  b = pair.latest.hits[i],
                  total = [25, 20, 26, 30][i]
                return (
                  <tr key={i}>
                    <th scope="row">{name}</th>
                    <td>
                      {a}/{total}
                    </td>
                    <td>
                      {b}/{total}
                    </td>
                    <td className={b > a ? 'good' : b < a ? 'warning' : ''}>
                      {b === a ? '持平' : b > a ? '+' + (b - a) : b - a}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <small>各卷难度有差异，单次答对题数的变化仅供参考。</small>
        </>
      )}
      <h2 className="wash-title">{repeated.length ? '常错题型' : '题型练习'}</h2>
      <p>
        {repeated.length ? '有 ' + repeated.length + ' 类题在不同试卷中反复出错。' : ''}
        只统计首次限时记录完整的试卷，每组最多练 3 题。
      </p>
      {pending.length === 0 ? (
        <p>本轮考后练习已完成</p>
      ) : (
        pending.slice(0, 3).map((t) => (
          <article key={t.skill + t.name} className="focus-drill">
            <h3>
              {t.name}（{t.skill}）
            </h3>
            <small>
              共 {t.total} 题，错 {t.missed} 题（涉及 {t.affected} 套卷）
            </small>
            <p>{adviceFor({ bank: t.skill, type: t.name })}</p>
            <button className="link" onClick={() => go(focusPath(t.review[0]))}>
              练 {Math.min(3, t.review.length)} 道{t.name}
              <ArrowRight />
            </button>
          </article>
        ))
      )}
      <details className="skill-breakdown">
        <summary>查看全部 {all.length} 类题的首次成绩</summary>
        {all.map((t) => (
          <div key={t.skill + t.name}>
            <span>
              {t.name}（{t.skill}）
            </span>
            <b>
              {t.total - t.missed}/{t.total}
            </b>
            {t.review.length > 0 && (
              <button
                className="link"
                aria-label={'练习' + t.skill + t.name}
                onClick={() => go(focusPath(t.review[0]))}
              >
                练习
                <ChevronRight />
              </button>
            )}
          </div>
        ))}
      </details>
    </section>
  )
}
