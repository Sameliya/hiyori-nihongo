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
          <h2 className="wash-title">两次限时首卷</h2>
          <p>前一份交卷到后一份开考，至少相隔 24 小时。表中只比较答对题数。</p>
          <table>
            <caption className="journal-sr">整卷分项答对数</caption>
            <thead>
              <tr>
                <th scope="col">分项</th>
                <th scope="col">{formName(pair.earlier.id)}</th>
                <th scope="col">{formName(pair.latest.id)}</th>
                <th scope="col">相差</th>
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
                      {a} / {total}
                    </td>
                    <td>
                      {b} / {total}
                    </td>
                    <td className={b > a ? 'good' : b < a ? 'warning' : ''}>
                      {b === a ? '持平' : b > a ? '+' + (b - a) : b - a}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <small>不同卷子的题目难度有差异。一次多对或少对几题，还不能判断是否进步。</small>
        </>
      )}
      <h2 className="wash-title">{repeated.length ? '反复出错的题型' : '按题型练一组'}</h2>
      <p>
        {repeated.length ? '有 ' + repeated.length + ' 类题在不同卷里都出过错。' : ''}
        只看完整限时首卷。先练多次出错的题型，每组最多三道。
      </p>
      {pending.length === 0 ? (
        <p>这一批考后练习都处理完了。</p>
      ) : (
        pending.slice(0, 3).map((t) => (
          <article key={t.skill + t.name} className="focus-drill">
            <h3>
              {t.skill} · {t.name}
            </h3>
            <small>
              {t.total} 道错了 {t.missed} 道 · 涉及 {t.affected} 套卷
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
        <summary>看全部 {all.length} 类首答</summary>
        {all.map((t) => (
          <div key={t.skill + t.name}>
            <span>
              {t.skill} · {t.name}
            </span>
            <b>
              {t.total - t.missed} / {t.total}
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
