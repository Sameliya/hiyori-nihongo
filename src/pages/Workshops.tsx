import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronRight,
  History,
  Search,
  Volume2,
  X,
} from 'lucide-react'
import { useApp, cx } from '../lib/app'
import { useSoundWorkshop, useContrastWorkshop } from '../lib/resources'
import {
  audioFor,
  questionFor,
  workshopCue,
  workshopId,
  type WorkshopItem,
  type Rule,
  type MeaningCase,
  type ReadingCase,
} from '../lib/workshops'
import { enqueue, fix, logEvent, mistake } from '../lib/profile'
import { shuffle } from '../lib/exam'
import { compareText } from '../lib/japanese'
import { toHiragana } from 'wanakana'
import { stop } from '../lib/voice'
import { AudioButton } from '../ui/AudioButton'
import { Japanese, RubyToggle } from '../ui/Japanese'
import './workshops.css'
function Voice({ item }: { item: WorkshopItem }) {
  return <AudioButton icon text={audioFor(item)} label={'听' + item.term + '的读音'} />
}
function Example({ item, translated = true }: { item: MeaningCase; translated?: boolean }) {
  return (
    <section className="contrast-example">
      <div className="row">
        <Japanese text={item.example} interactive={false} />
        <AudioButton icon text={item.example} label="听例句" />
      </div>
      {translated && <p>{item.translation}</p>}
    </section>
  )
}
function ReadingExample({ item }: { item: ReadingCase }) {
  const start = item.reading.indexOf(item.focus)
  const before = item.reading.slice(0, start),
    after = item.reading.slice(start + item.focus.length)
  return (
    <div className="reading-example">
      <div className="reading-kana">
        <span lang="ja">{item.term}</span>
        <small>{item.zh}</small>
      </div>
      <div className="reading-kana">
        <b lang="ja">
          {before}
          <em>{item.focus}</em>
          {after}
        </b>
        <Voice item={item} />
      </div>
    </div>
  )
}
function PracticeSet({ items, finish }: { items: WorkshopItem[]; finish: () => void }) {
  const { commit, p, go } = useApp()
  const [trial, restart] = useState(() =>
    shuffle(items.length, p.created + Date.now())
      .slice(0, 5)
      .map((i) => items[i]),
  )
  const [i, move] = useState(0)
  const [pick, setPick] = useState<number>()
  const [recall, mode] = useState(true)
  const [written, type] = useState('')
  const [missed, miss] = useState<WorkshopItem[]>([])
  const [seed] = useState(() => Math.round(Math.random() * 200000000))
  const lock = useRef(false)
  const top = useRef<HTMLDivElement>(null)
  const item = trial[i]
  function scroll() {
    requestAnimationFrame(() => {
      const anchor = top.current
      if (anchor && (innerWidth < 825 || anchor.getBoundingClientRect().top < 70))
        anchor.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
  }
  useEffect(() => {
    scroll()
    return () => stop()
  }, [i])
  if (!item)
    return (
      <div ref={top} className="paper pad stack workshop-test">
        <span className="eyebrow">本组记录</span>
        <h2>
          答对 {trial.length - missed.length} / {trial.length}
        </h2>
        <p>
          {missed.length
            ? '下列词已加入错题本。可以只重做这几题。'
            : '这组已读完。稍后换个顺序再回忆一次。'}
        </p>
        {missed.map((entry) => (
          <div key={entry.term} className="missed-word">
            <Voice item={entry} />
            <b lang="ja">{entry.term}</b>
            <span>
              {entry.reading} · {entry.zh}
            </span>
          </div>
        ))}
        <div className="row wrap">
          {missed.length > 0 && (
            <button
              className="btn primary"
              onClick={() => {
                restart(missed)
                miss([])
                move(0)
                setPick(undefined)
                type('')
                lock.current = false
              }}
            >
              只练错词
            </button>
          )}
          <button className="btn secondary" onClick={finish}>
            返回词表
          </button>
          <button className="link" onClick={() => go('review/' + items[0].kind)}>
            去复习 <ArrowRight />
          </button>
        </div>
      </div>
    )
  const task = questionFor(item)
  const sound = item.kind === 'sound'
  const show = pick !== undefined
  const typed = sound && recall
  const value = toHiragana(written.trim().normalize('NFKC'))
  const comparison = typed && value ? compareText(value, item.reading) : null
  function answer(index: number) {
    if (lock.current) return
    lock.current = true
    const id = workshopId(item)
    const ok = index === 0
    const recorded = commit((s) => {
      logEvent(s, id, '词汇', ok, 5, s.day)
      if (ok) {
        fix(s, id)
        if (!s.cards['err:' + id]) enqueue(s, workshopCue(item, s.day))
      } else
        mistake(s, {
          id,
          day: s.day,
          skill: '词汇',
          prompt: task.prompt,
          given: typed ? value : task.choices[index],
          answer: task.answer,
          options: typed ? undefined : task.choices,
          why: sound ? task.why : item.term + '（' + item.reading + '）\n' + task.why,
          audio: sound ? audioFor(item) : item.example,
        })
    })
    if (!recorded) {
      lock.current = false
      return
    }
    setPick(index)
    if (!ok) miss([...missed, item])
  }
  return (
    <section className="paper pad stack workshop-test" ref={top}>
      <div className="row split wrap">
        <b>
          专项快测　{i + 1} / {trial.length}
        </b>
        <button className="link" onClick={finish}>
          返回词表
        </button>
      </div>
      <progress value={i + Number(show)} max={trial.length} />
      {sound ? (
        <div className="quiz-sound">
          <span lang="ja">{item.term}</span>
          <p>表示“{item.zh}”时，这个词怎么读？</p>
        </div>
      ) : (
        <>
          <h2>这句话里的「{item.term}」是什么意思？</h2>
          <Example item={item} translated={false} />
        </>
      )}
      {sound && (
        <div className="segments dictate-modes">
          <button disabled={show} aria-pressed={recall} onClick={() => mode(true)}>
            写出读音
          </button>
          <button disabled={show} aria-pressed={!recall} onClick={() => mode(false)}>
            看选项
          </button>
        </div>
      )}
      {typed ? (
        <form
          className="quiz-input"
          onSubmit={(e) => {
            e.preventDefault()
            if (comparison && !show) answer(comparison.exact ? 0 : 1)
          }}
        >
          <label>
            读音
            <input
              value={written}
              aria-label="写出假名"
              placeholder="输入假名或罗马音"
              maxLength={64}
              disabled={show}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => type(e.target.value)}
            />
          </label>
          <button className="btn primary" disabled={!value || show} type="submit">
            核对读音
          </button>
          {value && value !== written && (
            <small className="muted" lang="ja">
              读作　{value}
            </small>
          )}
        </form>
      ) : (
        <div className="answer-grid">
          {shuffle(task.choices.length, seed + i * 853).map((n, j) => (
            <button
              className={cx(
                'answer',
                show && n === 0 && 'correct',
                show && n === pick && n !== 0 && 'incorrect',
              )}
              disabled={show}
              key={n}
              onClick={() => answer(n)}
            >
              <b>{String.fromCharCode(65 + j)}</b>
              <span lang={sound ? 'ja' : 'zh'}>{task.choices[n]}</span>
            </button>
          ))}
        </div>
      )}
      {show && (
        <>
          <div className={cx('feedback', pick === 0 ? 'ok' : 'warn')} role="status">
            <div className="row split">
              <strong>
                {pick === 0 ? '答对了' : sound ? '再听一次' : '再看语境'} · {item.reading}　{item.zh}
              </strong>
              <Voice item={item} />
            </div>
            {typed && comparison && !comparison.exact && (
              <div className="pronunciation-diff">
                {comparison.diffs.slice(0, 3).map((diff, i) => (
                  <p key={i}>
                    第 {diff.index} 处　<del>{diff.given || '漏写'}</del> → <b>{diff.want || '删去'}</b>　
                    {diff.note}
                  </p>
                ))}
              </div>
            )}
            <p className="prewrap">{task.why}</p>
            <p className="small">{pick === 0 ? '已列入复习。' : '已加入错题本，之后可以单独复习。'}</p>
          </div>
          <button
            className="btn primary"
            onClick={() => {
              lock.current = false
              type('')
              move(i + 1)
              setPick(undefined)
            }}
          >
            {i === trial.length - 1 ? '查看本组记录' : '下一题'}
            <ArrowRight />
          </button>
        </>
      )}
    </section>
  )
}
type Group = { key: string; label: string; category?: string }
function Article({ entry, rule }: { entry: WorkshopItem; rule?: Rule }) {
  if (entry.kind === 'meaning')
    return (
      <article className="paper pad stack compare-card">
        <div className="row split wrap">
          <div className="term-read">
            <h2 lang="ja">{entry.term}</h2>
            <span lang="ja">{entry.reading}</span>
            <Voice item={entry} />
          </div>
          <RubyToggle />
        </div>
        <Example item={entry} />
        <div className="compare-pair">
          <div>
            <small>在这句话里</small>
            <b>{entry.zh}</b>
          </div>
          <div>
            <small>容易误读成</small>
            <b>{entry.trap}</b>
          </div>
        </div>
        <p className="usage-note">{entry.explain}</p>
      </article>
    )
  return (
    <article className="paper pad stack sound-card">
      <h2>{rule!.label}</h2>
      <p>{rule!.explanation}</p>
      <div className="phonetic-rail">
        <div>
          <span lang="ja">{entry.han}</span>
          <small>普通话 · {entry.pinyin}</small>
        </div>
        <ArrowRight aria-hidden />
        <div>
          <span lang="ja">{entry.focus}</span>
          <small>在「{entry.term}」中</small>
        </div>
      </div>
      <ReadingExample item={entry} />
      <p className="usage-note">{entry.hint}</p>
      <div className="caution">
        <b>不能照搬的地方</b>
        <p>{rule!.limit}</p>
      </div>
    </article>
  )
}
function Workshop({ groups, items, rules }: { groups: Group[]; items: WorkshopItem[]; rules?: Rule[] }) {
  const { p, commit, go, open, draft } = useApp()
  const sound = !!rules
  const kind = sound ? 'sound' : 'meaning'
  const store = 'workshop:' + kind
  const [query, search] = useState('')
  const [quiz, run] = useState(false)
  const [showAll, all] = useState(false)
  const [tabular, table] = useState(false)
  const selected = items.find((x) => x.term === p.drafts[store]) || items[0]
  const currentGroup = selected.group
  const group = groups.find((g) => g.key === currentGroup)!
  const selectedRule = rules?.find((r) => r.id === group.key)
  const normalizeQuery = (s: string) =>
    s
      .normalize('NFKC')
      .trim()
      .toLowerCase()
      .replace(/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/g, (ch) => ch.normalize('NFD')[0])
  const norm = normalizeQuery(query)
  const choices = norm
    ? items.filter((w) =>
        [
          w.term,
          w.reading,
          w.zh,
          ...(w.kind === 'sound' ? [w.han, w.pinyin] : [w.trap, w.explain, w.example]),
        ].some((s) => normalizeQuery(s).includes(norm)),
      )
    : items.filter((w) => w.group === currentGroup)
  const entry = choices.find((w) => w === selected) || choices.find((w) => w.term === norm) || choices[0]
  const activeRule = norm && entry ? rules?.find((r) => r.id === entry.group) : selectedRule
  const index = choices.indexOf(entry)
  const id = entry && workshopId(entry)
  const queued = !!id && (!!p.cards[id] || !!p.cards['err:' + id])
  const answerCount = items.filter((w) => p.awards[workshopId(w)]).length
  const groupCount = choices.filter((w) => p.awards[workshopId(w)]).length
  const sheet = useRef<HTMLElement>(null)
  useEffect(() => () => stop(), [entry, quiz])
  function read(w: WorkshopItem, scroll = false) {
    draft(store, w.term)
    if (scroll)
      requestAnimationFrame(() => sheet.current?.scrollIntoView({ block: 'start', behavior: 'instant' }))
  }
  function selectGroup(k: string) {
    const match = items.find((w) => w.group === k)
    if (!match) return
    search('')
    run(false)
    all(false)
    read(match)
  }
  function practice() {
    if (choices.length) {
      stop()
      run(true)
    }
  }
  return (
    <main className="workshop stack">
      <div className="row split wrap">
        <button className="link" onClick={() => open('工具')}>
          <ArrowLeft />
          工具箱
        </button>
        <button className="link" onClick={() => go('review/' + kind)}>
          <History />
          复习本项
        </button>
      </div>
      <header className="workshop-heading">
        <h1>{sound ? '汉字音读推演工坊' : '日中同形异义防坑表'}</h1>
        <p>
          {sound
            ? '从中文拼音和声旁提出猜想，再听熟词。古入声要看字音史，不能靠普通话拼音直接还原。'
            : '日中有些词写法相近，意思却会随场合变化。先读日文例句，再看看中文习惯会把你带到哪里。'}
        </p>
        <div className="workshop-progress">
          <span>
            {groups.length} {sound ? '条线索' : '类场景'} · {items.length} {sound ? '个词例' : '组对照'}
          </span>
          <progress value={answerCount} max={items.length} aria-label="累计答对" />
          <span>已答对 {answerCount}</span>
        </div>
      </header>
      <div className="workshop-grid">
        <aside className="lab-menu">
          <label className="lab-search">
            <Search size={17} />
            <input
              maxLength={100}
              disabled={quiz}
              aria-label="查找训练词"
              value={query}
              placeholder={sound ? '搜汉字、假名或拼音' : '搜日文、读音或中文意思'}
              onChange={(e) => search(e.target.value)}
            />
            {query && (
              <button className="icon" disabled={quiz} aria-label="清空查找" onClick={() => search('')}>
                <X />
              </button>
            )}
          </label>
          <select
            aria-label="选择训练组"
            value={norm ? 'search' : currentGroup}
            onChange={(e) => selectGroup(e.target.value)}
          >
            {norm && <option value="search">查找结果 · {choices.length} 个</option>}
            {groups.map((g) => (
              <option key={g.key} value={g.key}>
                {g.category ? g.category + ' · ' : ''}
                {g.label}
              </option>
            ))}
          </select>
          <nav aria-label="训练组">
            {groups.map((g, i) => (
              <div key={g.key}>
                {g.category && groups[i - 1]?.category !== g.category && <p>{g.category}</p>}
                <button onClick={() => selectGroup(g.key)} aria-pressed={!norm && currentGroup === g.key}>
                  <span>{g.label}</span>
                  <small>{items.filter((t) => t.group === g.key).length}</small>
                </button>
              </div>
            ))}
          </nav>
        </aside>
        <section className="lab-body stack" ref={sheet}>
          {quiz && choices.length ? (
            <PracticeSet items={choices} finish={() => run(false)} />
          ) : entry ? (
            <>
              <div className="row split wrap training-top">
                <b>
                  {norm ? '查找结果' : group.label}{' '}
                  <small>
                    　{index + 1} / {choices.length}
                  </small>
                </b>
                <button className="btn secondary" onClick={practice}>
                  专项快测
                  <ChevronRight />
                </button>
              </div>
              <Article entry={entry} rule={activeRule} />
              <div className="lab-actions">
                <button
                  className="link"
                  disabled={index === 0}
                  onClick={() => read(choices[index - 1], true)}
                >
                  <ArrowLeft />
                  上一个
                </button>
                <button
                  className="btn primary"
                  onClick={() =>
                    queued ? go('review/' + kind) : commit((s) => enqueue(s, workshopCue(entry, s.day)))
                  }
                >
                  {queued ? <Check /> : <Bookmark />}
                  {queued ? '已加入复习' : '加入复习'}
                </button>
                <button
                  className="link"
                  onClick={() => {
                    if (index + 1 < choices.length) read(choices[index + 1], true)
                    else practice()
                  }}
                >
                  {index + 1 === choices.length ? '做快测' : '下一个'}
                  <ArrowRight />
                </button>
              </div>
              <div className="group-words">
                <div className="row split wrap">
                  <h3>本组词表</h3>
                  <span className="muted small">
                    答对 {groupCount} / {choices.length}
                  </span>
                  <button className="link" aria-pressed={tabular} onClick={() => table(!tabular)}>
                    {tabular ? '收起对照表' : '展开对照表'}
                  </button>
                </div>
                {tabular ? (
                  <table className="reference-table">
                    <thead>
                      <tr>
                        <th>日文与读音</th>
                        <th>{sound ? '词义' : '例中义项'}</th>
                        <th>{sound ? '目标读音' : '容易误读成'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {choices.slice(0, showAll ? choices.length : 24).map((w) => (
                        <tr key={w.term} className={w === entry ? 'selected' : ''}>
                          <td>
                            <button lang="ja" onClick={() => read(w, true)}>
                              <b>{w.term}</b>
                              <small>{w.reading}</small>
                            </button>
                          </td>
                          <td>{w.zh}</td>
                          <td>{w.kind === 'sound' ? w.han + ' · ' + w.focus : w.trap}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="word-chips">
                    {choices.slice(0, showAll ? choices.length : 24).map((w) => (
                      <button
                        lang="ja"
                        className="chip"
                        key={w.term}
                        aria-pressed={w === entry}
                        onClick={() => read(w, true)}
                      >
                        {w.term}
                        {p.awards[workshopId(w)] && <Check size={13} />}
                      </button>
                    ))}
                  </div>
                )}
                {choices.length > 24 && (
                  <button className="link" onClick={() => all(!showAll)}>
                    {showAll ? '收起' : '展开其余词条'}
                  </button>
                )}
              </div>
              <div className="row wrap muted small">
                <Volume2 size={16} />
                {sound
                  ? '读音按词列举。促音、连浊和训读例外请以实际词为准。'
                  : '含同形词、繁简对应词和按字面误读的常见表达。'}
              </div>
            </>
          ) : (
            <div className="paper pad stack">
              <h3>没找到这个词</h3>
              <p>可以输入一个汉字或换个中文说法。</p>
              <button className="link" onClick={() => search('')}>
                回到全部词条
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
export function SoundLaws() {
  const { items, rules } = useSoundWorkshop()
  return (
    <Workshop
      rules={rules}
      groups={rules.map((r) => ({ key: r.id, label: r.title, category: r.section }))}
      items={items}
    />
  )
}
export function Contrast() {
  const { items } = useContrastWorkshop()
  return (
    <Workshop
      groups={[...new Set(items.map((w) => w.group))].map((key) => ({ key, label: key }))}
      items={items}
    />
  )
}
