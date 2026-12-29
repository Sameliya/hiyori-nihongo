import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Bookmark, Check, RotateCcw } from 'lucide-react'
import { dayPath, useApp } from '../lib/app'
import { KanaPad } from '../ui/KanaPad'
import { AudioButton } from '../ui/AudioButton'
import { Japanese } from '../ui/Japanese'
import { stop } from '../lib/voice'
import { bundles } from './vocabulary'
import { cueFor, cursor, groups, kana, locate, options, problem, progress, record } from './practice'
import './advanced.css'

export function Advanced({ source }: { source?: number }) {
  const { p, go, confirm, draft, save, open, locked } = useApp()
  const ownKey = source ? cursor + ':' + source : cursor
  const initial = bundles.findIndex((b) => b.day === source)
  const { group, index } = locate(
    p.drafts[ownKey] ?? (initial !== -1 ? initial + '/0' : p.drafts[cursor]),
  )
  useEffect(() => () => stop(), [group, index])
  const current = groups[group]
  const reading = group === bundles.length
  const w = current.terms[index]
  const q = problem(w, reading)
  const cue = cueFor(w)
  const saved = progress(p, q)
  const [response, setResponse] = useState('')
  const [retrying, setRetrying] = useState(false)
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const serial = useRef(0)
  const items = current.terms.map((t) => progress(p, problem(t, reading)))
  const tried = items.filter((s) => s.first).length
  const ready = items.every((s) => s.solved)
  const show = (saved.solved && !retrying) || !!response
  const right = response ? response === q.answer : saved.solved
  const next = items.findIndex((_, i) => !items[(index + i + 1) % items.length].solved)
  function clear() {
    serial.current++
    setResponse('')
    setText('')
    setRetrying(false)
    setBusy(false)
  }
  useEffect(() => {
    clear()
  }, [group, index])
  function switchTo(n: number, i: number) {
    clear()
    draft(ownKey, n + '/' + i)
  }
  function groupStart(n: number) {
    const entry = groups[n].terms.findIndex((t) => !progress(p, problem(t, n === bundles.length)).solved)
    switchTo(n, Math.max(entry, 0))
  }
  async function submit(input: string) {
    const value = reading ? kana(input) : input
    if (!value || busy || show || locked) return
    const n = ++serial.current
    setBusy(true)
    const ok = await confirm((s) => record(s, q, value))
    if (serial.current !== n) return
    setBusy(false)
    if (ok) setResponse(value)
  }
  function tryAgain() {
    clear()
    setRetrying(true)
  }
  function bookmark() {
    if (p.items[cue.id]) {
      open('收藏', cue.front)
      return
    }
    const { id, day, kind, front, back, audio } = cue
    if (kind === '单词') save({ id, day, kind, front, back, audio }, cue)
  }
  return (
    <main className="narrow stack advanced">
      <div className="row split wrap">
        <button
          className="link"
          onClick={() => go(source ? 'journal/' + source + '/advanced' : 'journal')}
        >
          <ArrowLeft />
          回到手帐
        </button>
        <button className="link" onClick={() => go('review')}>
          去复习 <ArrowRight />
        </button>
      </div>
      <header>
        <div className="row wrap split">
          <h1>N1 词汇加练</h1>
          <button className="link" onClick={() => go('trial')}>
            独立短卷 <ArrowRight />
          </button>
        </div>
        <p className="muted">沿着五篇课文练 25 个词，再换六个句子写读音。加练不会改变模考分数。</p>
        <button className="link" onClick={() => go(source && source >= 61 ? 'press/' + source : 'press')}>
          想练语法？给沿途小报校稿 <ArrowRight />
        </button>
      </header>
      <select
        aria-label="选择加练主题"
        value={group}
        onChange={(e) => groupStart(Number(e.target.value))}
      >
        {groups.map((b, i) => (
          <option key={b.title} value={i}>
            {b.day ? '第 ' + b.day + ' 课 · ' : ''}
            {b.title}
          </option>
        ))}
      </select>
      <div className="practice-pages" role="group" aria-label="选择练习">
        {items.map((s, i) => (
          <button
            key={i}
            aria-current={i === index ? 'step' : undefined}
            aria-label={
              '第 ' +
              (i + 1) +
              ' 题，' +
              (s.correct ? '首答正确' : s.repaired ? '已订正' : s.first ? '待订正' : '未答')
            }
            onClick={() => switchTo(group, i)}
          >
            {i + 1}
            {s.solved ? <Check size={14} /> : s.first ? '·' : ''}
          </button>
        ))}
      </div>
      <article className="paper pad stack">
        <div className="row split wrap">
          <h2>{reading ? '用假名写出【　】中的读音' : '补全来信中的一句话'}</h2>
          <span className="muted small">
            {index + 1} / {items.length}
          </span>
        </div>
        <p lang="ja" className="practice-jp">
          {show ? q.sentence.replace('（　）', '【' + w.term + '】') : q.sentence}
        </p>
        {!show &&
          (reading ? (
            <form
              className="row wrap"
              onSubmit={(e) => {
                e.preventDefault()
                void submit(text)
              }}
            >
              <input
                aria-label="假名读音"
                placeholder="平假名或片假名"
                maxLength={64}
                autoComplete="off"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <button className="btn primary" disabled={busy || locked || !text.trim()}>
                核对读音
              </button>
              <KanaPad value={text} change={setText} disabled={busy || locked} limit={64} />
            </form>
          ) : (
            <div className="practice-options">
              {options(w, p.created).map((label) => (
                <button
                  key={label}
                  className="btn secondary"
                  disabled={busy || locked}
                  onClick={() => void submit(label)}
                  lang="ja"
                >
                  {label}
                </button>
              ))}
            </div>
          ))}
        {show && (
          <div className="stack">
            <div className={'feedback ' + (right ? 'ok' : 'warn')} role="status">
              {!response && saved.solved
                ? saved.repaired
                  ? '已订正'
                  : '首次答对'
                : right
                  ? saved.repaired
                    ? '已订正'
                    : '本次答对了'
                  : '刚才答的是「' +
                    response +
                    '」。' +
                    (reading ? '读一遍正确的假名，再关掉提示重写。' : '比较一下例句里的搭配。')}
            </div>
            <div className="row wrap split">
              <div>
                <strong className="practice-jp" lang="ja">
                  {w.term}
                </strong>
                　<span lang="ja">{w.reading}</span>
                <AudioButton text={cue.audio} icon label={'听' + w.term} speed={p.speed} />
                <p>{w.zh}</p>
              </div>
              <button className="link" disabled={busy} onClick={bookmark}>
                <Bookmark />
                {p.items[cue.id] ? '查看收藏' : '收藏并加入复习'}
              </button>
            </div>
            <p>{reading ? w.prompt.replace('（　）', w.term) : w.note}</p>
            <div className="practice-example" lang="ja">
              <strong>{w.phrase}</strong>
              <p>
                <Japanese day={cue.day} text={w.example} />
              </p>
              <AudioButton text={w.example} label="听例句" speed={p.speed} />
            </div>
            <div className="row split wrap">
              <button className={right ? 'link' : 'btn primary'} onClick={tryAgain}>
                <RotateCcw />
                {right ? '再练一次' : '重新作答'}
              </button>
              {right &&
                (!ready ? (
                  <button
                    className="btn primary"
                    onClick={() => switchTo(group, (index + next + 1) % items.length)}
                  >
                    下一题
                    <ArrowRight />
                  </button>
                ) : (
                  <button
                    className="btn primary"
                    onClick={() => (group === groups.length - 1 ? go('review') : groupStart(group + 1))}
                  >
                    {reading ? '去复习' : '下一组'}
                    <ArrowRight />
                  </button>
                ))}
            </div>
          </div>
        )}
      </article>
      <div className="row split wrap muted small">
        <span>
          本组已答 {tried}　首答正确 {items.filter((s) => s.correct).length}　已订正{' '}
          {items.filter((s) => s.repaired).length}
        </span>
        {!reading && (
          <button className="link" onClick={() => go(dayPath(current.day, 3))}>
            读相关课文
            <ArrowRight />
          </button>
        )}
      </div>
    </main>
  )
}
