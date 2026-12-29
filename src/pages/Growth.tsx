import { catalog } from '../lib/resources'
import { firstPaper, fullPapers, independentPaper, formName, isFull, reserves } from '../lib/editions'
import { gradeSections } from '../lib/exam'
import { useState } from 'react'
import {
  Award,
  CalendarDays,
  Check,
  ChevronRight,
  Flame,
  Flag,
  Library,
  MapPin,
  ShieldCheck,
  Star,
  Ticket,
  Trophy,
} from 'lucide-react'
import { art } from './Map'
import { errands } from '../data/errands'
import { SymbolOf } from '../ui/Emblem'
import { useApp, dayPath, cx } from '../lib/app'
import {
  currentXp,
  completed,
  dateKey,
  diagnostics,
  streak,
  offsetDate,
  dayDone,
  plan,
  stepNames,
  errors,
  type Profile,
} from '../lib/profile'
import { dayLabel, routes, region } from '../lib/course'
import { useLesson, directory as lessons } from '../lib/resources'
import { Picture } from '../ui/Loading'
import { notify } from '../lib/storage'

export function rank(p: Profile) {
  const xp = currentXp(p)
  const thresholds = [0, 100, 450, 1250, 3200, 6800, 10000]
  const i = thresholds.findLastIndex((n) => xp >= n)
  return {
    xp,
    level: i + 1,
    name: ['启程旅人', '山海漫游者', '街巷向导', '群峰行者', '日语巡礼者', '都心通', '百日名人'][i],
    gap: thresholds[i + 1] - xp,
  }
}
function passport(p: Profile) {
  const total = completed(p).length
  const scored = p.scores.filter((c) => c.passed)
  const done = Object.values(p.mistakes).filter((m) => m.solved)
  const kana = Object.values(p.kanaLog).filter((list) =>
    list.some((v) => ['手写', '辨形', '认读'].includes(v)),
  ).length
  return [
    ['第一步', '第一次有效作答', p.log.some((v) => v.good)],
    ['旅途信使', '完成五地支线委托', errands.every((_, i) => p.awards['side:' + i])],
    ['落笔成形', '完成一次假名描红', Object.values(p.kanaLog).some((m) => m.includes('手写'))],
    [
      '假名达人',
      '练完两套基本假名',
      kana >= 92 &&
        'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'
          .split('')
          .every((c) =>
            [c, String.fromCharCode(c.charCodeAt(0) + 96)].every((k) =>
              p.kanaLog[k]?.some((m) => ['手写', '辨形', '认读'].includes(m)),
            ),
          ),
    ],
    ['首枚御朱印', '完整通过一课', total > 0],
    ['扭转局面', '订正五道错题', done.length >= 5],
    [
      '旅途中写作',
      '完成三篇主题短文',
      Object.values(p.steps).filter((s) => s.includes('作文')).length >= 3,
    ],
    ['回声', '完成一次录音回放', Object.values(p.steps).some((s) => s.includes('录音自查'))],
    ['不忘旧友', '复习二十次', p.log.filter((e) => e.kind === '温习').length >= 20],
    ['坚持七天', '累计七个练习日', streak(p).attended.size >= 7],
    ['一周一印', '通过周测', scored.some((c) => c.id.startsWith('boss'))],
    ['百日巡礼', '收集全部百枚御朱印', total === 100],
    [
      '东京之巅',
      '首次完成一套 N1 整卷，限时作答、听完所有题并达到练习线',
      fullPapers.some((id) => {
        const attempt = firstPaper(p, id)
        return !!attempt?.passed && independentPaper(attempt.sitting)
      }),
    ],
  ] as const
}
function Radar() {
  const { p } = useApp()
  const data = diagnostics(p)
  function xy(i: number, r: number) {
    const a = (Math.PI * i) / 3
    return [140 + r * Math.sin(a), 130 - r * Math.cos(a)]
  }
  const points = (values: number[]) => values.map((v, i) => xy(i, v).join(',')).join(' ')
  return (
    <div className="radar">
      <svg viewBox="0 0 280 260" role="img" aria-label="听说读写词汇语法首答正确率">
        {[1, 2, 3, 4].map((i) => (
          <polygon fill="none" stroke="#d8e0d8" key={i} points={points(data.map(() => i * 21))} />
        ))}
        {data.map((t, i) => {
          const [x, y] = xy(i, 84),
            [a, b] = xy(i, 111)
          return (
            <g key={t.skill}>
              <line x1="140" y1="130" x2={x} y2={y} stroke="#d8e0d8" />
              <text x={a} y={b} fontSize="13" fill="#40575b" textAnchor="middle">
                {t.skill}
                <tspan x={a} dy="15">
                  {t.total ? t.accuracy + '%' : '—'}
                </tspan>
              </text>
            </g>
          )
        })}
        <polygon
          fill="#2685703d"
          stroke="#147362"
          strokeWidth="2.5"
          points={points(data.map((v) => v.accuracy * 0.84))}
        />
      </svg>
      <div>
        {data.map((t) => (
          <div className="row split wrap" key={t.skill}>
            <b>{t.skill}</b>
            <span>
              {t.total ? t.right + ' / ' + t.total : '—'}
              {t.repeated > 0 && <small className="muted"> · 重做 {t.repeated}</small>}
              {t.self > 0 && <small className="muted"> · 自评与复习 {t.self}</small>}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
function ExamHistory() {
  const { p, go } = useApp()
  const [level, choose] = useState(
    p.scores.find((r) => /^N[1-5]$/.test(r.id) || isFull(r.id))?.id || region(p.day).level,
  )
  const [limit, more] = useState(5)
  const attempts = p.scores.filter((r) => r.id === level)
  const scores = attempts.map((s) => ({
    ...s,
    parts: gradeSections(level, catalog.tests[level].banks, s.sitting.answers).parts,
  }))
  return (
    <section className="exam-history stack">
      <div className="row split wrap">
        <h3>历次模考 · 分项变化</h3>
        <select
          aria-label="模考记录级别"
          value={level}
          onChange={(e) => {
            choose(e.target.value)
            more(5)
          }}
        >
          {routes.map((r) => (
            <option key={r.level} value={r.level}>
              {isFull(r.level) ? formName(r.level) : r.level} ·{' '}
              {p.scores.filter((s) => s.id === r.level).length} 次
            </option>
          ))}
          {reserves.map((id) => (
            <option key={id} value={id}>
              {formName(id)} · {p.scores.filter((s) => s.id === id).length} 次
            </option>
          ))}
        </select>
      </div>
      {!scores.length ? (
        <p>还没有 {level} 成绩。交卷后，可以在这里查看各部分的得分。</p>
      ) : (
        <>
          <p className="small muted">
            {level} 首次交卷 {attempts.at(-1)!.score} 分，共交卷 {attempts.length} 次。
            分项与上一次交卷比较。同卷重做会受记忆影响。
          </p>
          {scores.slice(0, limit).map((result, i) => (
            <article key={result.at} className="past-paper stack short">
              <div className="row split wrap">
                <div>
                  <b>
                    {level}　{result.score} / 180
                  </b>
                  <p className="muted small">
                    {new Date(result.at).toLocaleString('zh-CN', {
                      month: 'numeric',
                      day: 'numeric',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    · {result.sitting.timed ? '限时' : '自由练习'} ·{' '}
                    {i === scores.length - 1 ? '首次交卷' : '同卷重做'}
                  </p>
                </div>
                <button className="link" onClick={() => go('result/' + level + '/' + result.at)}>
                  看解析 <ChevronRight />
                </button>
              </div>
              {result.parts.map((item, j) => {
                const prev = scores[i + 1]?.parts[j]
                const delta = prev ? item.points - prev.points : null
                return (
                  <div key={item.name} className="past-part">
                    <span>{item.name}</span>
                    <progress value={item.points} max={item.max} aria-label={item.name + '得分'} />
                    <b>
                      {item.points} / {item.max}
                    </b>
                    <span className={delta && delta > 0 ? 'good' : 'muted'}>
                      {delta === null ? '首次' : delta === 0 ? '持平' : delta > 0 ? '+' + delta : delta}
                    </span>
                  </div>
                )
              })}
            </article>
          ))}
          {scores.length > limit && (
            <button className="link" onClick={() => more(limit + 5)}>
              查看更早的记录
            </button>
          )}
        </>
      )}
      <p className="muted small">模拟分按答对比例换算，与正式考试的量尺分不同。</p>
      <button className="btn secondary" onClick={() => go('exam/' + level)}>
        打开 {level} 模拟考 <ChevronRight />
      </button>
    </section>
  )
}
import { MasteryPanel } from '../knowledge'
import { EditionLink } from '../edition'
export function Growth() {
  const { p, go, open, commit } = useApp()
  const { chain, canSave, gap, attended } = streak(p)
  const xp = rank(p)
  const calendar = Array.from({ length: 84 }, (_, i) => offsetDate(i - 83))
  const counts = new Map<string, number>()
  p.log.forEach((t) => {
    const k = dateKey(t.at)
    counts.set(k, (counts.get(k) || 0) + 1)
  })
  const insight = plan(p)
  return (
    <div className="stack growth">
      <div className="growth-heading row split">
        <div>
          <span className="eyebrow">
            等级 {xp.level} · {xp.name}
          </span>
          <h2>{p.name}</h2>
          <p>
            {xp.xp} 点经验　{xp.gap > 0 ? '还差 ' + xp.gap + ' 点升级' : '巡礼最高级'}
          </p>
        </div>
        <Picture image="haru" width="78" alt="小晴" />
      </div>
      <div className="numbers-grid">
        <button onClick={() => open('成就')}>
          <Star />
          御朱印<b>{completed(p).length}</b>
        </button>
        <button onClick={() => open('收藏')}>
          <Library />
          收藏<b>{Object.keys(p.items).length}</b>
        </button>
        <button onClick={() => open('错题')}>
          <Flag />
          待订正<b>{errors(p).length}</b>
        </button>
        <button onClick={() => go('review')}>
          <Check />
          复习次数<b>{p.log.filter((e) => e.kind === '温习').length}</b>
        </button>
      </div>
      <div className="row split wrap">
        <h3 className="row">
          <CalendarDays />
          最近十二周
        </h3>
        <span className="row small">
          <Flame size={17} />
          连续 {chain} 天 · 累计 {attended.size} 天
        </span>
      </div>
      <div className="heat">
        {calendar.map((k) => {
          const n = counts.get(k) || 0
          return (
            <span
              key={k}
              title={k + ' · ' + n + ' 次'}
              style={{
                background: ['#e9eae2', '#bbdfcc', '#73b598', '#348c76', '#175c54'][
                  n >= 16 ? 4 : n >= 8 ? 3 : n >= 3 ? 2 : n ? 1 : 0
                ],
              }}
            />
          )
        })}
      </div>
      <p className="muted small">每列七天，最右下格是今天。颜色越深，当天练习越多。</p>
      <div className="soft">
        <b className="row">
          <Ticket size={18} />
          休息券 · {canSave} 张
        </b>
        <p>每学满七天就能领一张。昨天没学，可以用一张券保留连续天数，累计天数不变。</p>
        {gap && canSave > 0 && (
          <button className="link" onClick={() => commit((s) => s.keepAlive.push(offsetDate(-1)))}>
            用一张券保护昨天 <ShieldCheck />
          </button>
        )}
      </div>
      <button className="btn secondary" onClick={() => go('readiness')}>
        N1 备考记录 <ChevronRight />
      </button>
      <MasteryPanel />
      <EditionLink />
      <h3>能力雷达 · 首答正确率</h3>
      <Radar />
      <p className="muted small">
        合并各级练习，每题只取第一次作答，每项看最近 40 道新题。考试按首次交卷计分，未答计错。
        同题重做、订正、自评和复习另计次数。横线表示没有首答记录。
      </p>
      <div className="soft">
        {insight.advice}
        <br />
        <button className="link" onClick={() => open('伴学', '顾问')}>
          获取学习建议 <ChevronRight />
        </button>
      </div>
      <ExamHistory />
      <button className="btn secondary" onClick={() => open('存档')}>
        导出或恢复进度
      </button>
    </div>
  )
}
export function Passport({ initial }: { initial: string }) {
  const { p, go } = useApp()
  const [which, setWhich] = useState(initial === '见闻' ? 2 : 0)
  const [zone, setZone] = useState(region(p.day))
  const [pick, setPick] = useState(p.day)
  const badges = passport(p)
  const d = useLesson(pick),
    done = dayDone(p, pick)
  return (
    <div className="stack">
      <div className="segments">
        {['御朱印', '成就', '旅途见闻'].map((name, i) => (
          <button key={i} aria-pressed={which === i} onClick={() => setWhich(i)}>
            {name}
          </button>
        ))}
      </div>
      {which === 1 ? (
        <>
          <h3 className="row">
            <Award />
            获得 {badges.filter((a) => a[2]).length} / {badges.length}
          </h3>
          <div className="medal-grid">
            {badges.map(([title, how, hit]) => (
              <div key={title} className={cx('medal', hit && 'won')}>
                <Trophy />
                <div>
                  <b>{title}</b>
                  <p>{how}</p>
                </div>
                {hit && <Check />}
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="row split wrap">
            <h3>
              {which === 2 ? '旅途手记' : '通关纪念'} · {completed(p).length} / 100
            </h3>
            <select
              value={zone.level}
              aria-label="收藏区域"
              onChange={(e) => {
                const z = routes.find((r) => r.level === e.target.value)!
                setZone(z)
                setPick(z.start)
              }}
            >
              {routes.map((r) => (
                <option key={r.level} value={r.level}>
                  {r.zone} · {r.level}
                </option>
              ))}
            </select>
          </div>
          <div className="passport-picture">
            <Picture image={art[routes.indexOf(zone)]} alt={zone.zone} />
          </div>
          {p.awards['side:' + routes.indexOf(zone)] && (
            <div className="badge teal">支线纪念 · {errands[routes.indexOf(zone)].collect}</div>
          )}
          <section className="soft">
            <div className="row split wrap">
              <b className="row">
                <MapPin size={16} />
                {dayLabel(pick)} · {done ? d.culture[0] : d.title}
              </b>
              <span className="badge">{done ? '已解锁' : '旅途中'}</span>
            </div>
            <p>{done ? d.culture[1] : '学完这一课的六节，就能读到这则见闻。'}</p>
            <button
              className="link"
              onClick={() =>
                go(
                  dayPath(
                    pick,
                    Math.max(
                      0,
                      stepNames.findIndex((t) => !p.steps[pick]?.includes(t)),
                    ),
                  ),
                )
              }
            >
              {done ? '重新探访' : '继续学习'} <ChevronRight />
            </button>
          </section>
          <div className="stamps">
            {lessons
              .filter((l) => region(l.day) === zone)
              .map((l) => (
                <button
                  key={l.day}
                  title={l.title}
                  className={cx(dayDone(p, l.day) && 'won', l.day === pick && 'chosen')}
                  onClick={() => {
                    setPick(l.day)
                    notify(dayLabel(l.day))
                  }}
                >
                  <SymbolOf index={routes.indexOf(zone)} />
                  <b>{dayLabel(l.day)}</b>
                </button>
              ))}
          </div>
        </>
      )}
    </div>
  )
}
