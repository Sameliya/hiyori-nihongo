import { readRecord } from '../lib/domains'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronRight,
  Clock3,
  History,
  List,
  Mail,
  Newspaper,
  Search,
} from 'lucide-react'
import { cx, useApp } from '../lib/app'
import { dayLabel, wordId } from '../lib/course'
import { wordCue } from '../lib/profile'
import { catalog, useCabinet, resource } from '../lib/resources'
import { newSeed } from '../adventure/session'
import { journalDay } from '../adventure/route'
import { chapterFor } from '../story/chapters'
import { stop } from '../lib/voice'
import { AudioButton } from '../ui/AudioButton'
import { Picture } from '../ui/Loading'
import { KanaPad } from '../ui/KanaPad'
import { reading } from '../postoffice/game'
import { useActionView } from '../ui/useActionView'
import {
  work,
  drawerKey,
  caseCursor,
  caseDay,
  casePath,
  inventory,
  phase,
  loadCase,
  pieces,
  promptAt,
  findType,
  type TypeAction,
  type TypeRecord,
} from './case'
import type { Sort, Tray } from './types'
import './typecase.css'

const when = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const traySize = 4
let lettering: Promise<void> | undefined
function loadType() {
  if (!catalog.typeface || typeof FontFace === 'undefined') return
  if (!lettering)
    lettering = resource(catalog.typeface)
      .then((r) => r.arrayBuffer())
      .then((bytes) => new FontFace('HiyoriType', bytes, { weight: '500' }).load())
      .then((face) => {
        document.fonts.add(face)
      })
      .catch(() => {
        lettering = undefined
      })
}

function useBlock() {
  const [tile, setTile] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    let url = ''
    loadType()
    void resource(catalog.art['type-block'], controller.signal)
      .then((r) => r.blob())
      .then((blob) => {
        if (controller.signal.aborted) return
        url = URL.createObjectURL(blob)
        setTile(url)
      })
      .catch(() => {
        /* A missing wood texture must not block the text. */
      })
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
      stop()
    }
  }, [])
  return tile ? ({ '--wood': 'url("' + tile + '")' } as CSSProperties) : undefined
}

export function Typecase({ source, index }: { source?: number; index?: number }) {
  const { p, go } = useApp()
  const last = Number(p.drafts[caseCursor])
  const day = source ?? (Number.isInteger(last) && last >= 1 && last <= 100 ? last : journalDay(p))
  const desk = useCabinet(day)
  const [now, refresh] = useState(Date.now)
  const [search, setSearch] = useState('')
  const image = useBlock()
  useEffect(() => {
    function update() {
      refresh(Date.now())
      loadType()
    }
    const timer = window.setInterval(update, 30000)
    window.addEventListener('focus', update)
    window.addEventListener('online', update)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', update)
      window.removeEventListener('online', update)
    }
  }, [])
  const progress = useMemo(() => inventory(p, catalog.cabinets, now), [p.drafts, p.domains, now])
  const set = progress.boxes[day - 1].trays
  const tray = index !== undefined && Number.isInteger(index) ? desk.trays[index] : undefined
  const result = findType(catalog.cabinets, search)
  const due = progress.due[0]
  const resume = progress.running
  const next =
    set.find((v) => v.status === 'read') ??
    set.find((v) => v.status === 'cast') ??
    set.find((v) => v.status === 'fresh')
  return (
    <main className={cx('typecase narrow', image && 'wood-ready')} style={image}>
      <nav className="post-nav">
        <button onClick={() => go(tray ? casePath(day) : 'office/' + day)}>
          <ArrowLeft />
          {tray ? '全部字盘' : '回到小邮局'}
        </button>
        <button onClick={() => go(day >= 61 ? 'press/' + day : 'press')}>
          <Newspaper />
          沿途小报
        </button>
      </nav>
      {!tray ? (
        <>
          <div className="type-title">
            <h1>活字房</h1>
            <span>已排 {progress.cast}/2136 字</span>
          </div>
          <section className="type-woodshop">
            <Picture image="type-room" alt="印刷所里，小晴叼着刚印好的报纸" />
            <p>每盘四个字。今天替小报排字，隔天再写整个词的读音。</p>
          </section>
          <section className="type-shortcuts">
            {resume && resume.day !== day && (
              <button className="link" onClick={() => go(casePath(resume.day, resume.index))}>
                <History />
                继续{dayLabel(resume.day)}第 {resume.index + 1} 盘<ChevronRight />
              </button>
            )}
            {due && (
              <button className="link" onClick={() => go(casePath(due.day, due.index))}>
                <Clock3 />
                练习读音（{progress.due.length} 盘）
                <ChevronRight />
              </button>
            )}
          </section>
          <div className="type-search">
            <select
              aria-label="切换字柜"
              value={day}
              onChange={(e) => {
                setSearch('')
                go(casePath(Number(e.target.value)))
              }}
            >
              {catalog.cabinets.map((v) => (
                <option value={v.day} key={v.day}>
                  {dayLabel(v.day)}　{chapterFor(v.day).place}（{[...v.keys].length} 字）
                </option>
              ))}
            </select>
            <label>
              <Search size={17} />
              <input
                type="search"
                value={search}
                placeholder="找一个字"
                aria-label="查找常用汉字"
                onChange={(e) => setSearch(e.target.value)}
                maxLength={12}
                lang="ja"
              />
            </label>
          </div>
          {search.trim() &&
            (result ? (
              <button className="type-found" onClick={() => go(casePath(result.day, result.index))}>
                <b lang="ja">{result.glyph}</b>在{dayLabel(result.day)}第 {result.index + 1} 盘
                <ChevronRight />
              </button>
            ) : (
              <p className="type-none" role="status">
                没在字表里找到这个字，请试试日语写法。
              </p>
            ))}
          <section className="drawers" aria-label={dayLabel(day) + '字盘'}>
            {set.map((row) => {
              const count = (row.s?.completed.length ?? 0) % traySize
              return (
                <button
                  key={row.index}
                  className={cx('type-drawer', row === next && 'next')}
                  aria-description={'第 ' + (row.index + 1) + ' 盘活字'}
                  onClick={() => go(casePath(day, row.index))}
                >
                  <small>{String(row.index + 1).padStart(2, '0')}</small>
                  <span className="drawer-row" lang="ja">
                    {[...row.glyphs].map((g) => (
                      <span className="type-block" key={g}>
                        <b>{g}</b>
                      </span>
                    ))}
                  </span>
                  <span className="drawer-label">
                    {row.status === 'dry'
                      ? '已排'
                      : row.status === 'filed'
                        ? '已完成'
                        : row.status === 'read'
                          ? '写读音'
                          : row.status === 'cast'
                            ? '继续 ' + count + '/4'
                            : '排字'}
                    <ChevronRight />
                  </span>
                </button>
              )
            })}
          </section>
          {day < 100 && (
            <button className="link" onClick={() => go(casePath(day + 1))}>
              下一站的字盘
              <ArrowRight />
            </button>
          )}
          <section className="type-stats">
            <h2 className="wash-title">排字记录</h2>
            <p>
              首次排对 {progress.first}/{progress.cast} 枚。隔天复习时，独立写对 {progress.retained}/
              {progress.read} 个词的读音。
            </p>
            <small>
              选字参照日本文化厅《常用汉字表》。每字一个用例，按旅途需要分盘，不对应 JLPT 分级。
            </small>
          </section>
        </>
      ) : (
        <Workbench
          key={day + '-' + tray.index}
          tray={tray}
          now={now}
          next={set.find((v) => v.status === 'fresh' && v.index !== tray.index)?.index}
        />
      )}
    </main>
  )
}

function Workbench({ tray, now, next }: { tray: Tray; now: number; next?: number }) {
  const { p, go, confirm, locked } = useApp()
  const [busy, wait] = useState(false)
  const [problem, warn] = useState('')
  const { day, index } = tray
  const raw = readRecord(p, drawerKey(day, index))
  const s = loadCase(raw, tray)
  const stage = s && phase(s, now)
  const blocked = busy || locked
  const renderKey = stage + '-' + s?.completed.length
  useEffect(() => {
    window.scrollTo(0, 0)
    return stop
  }, [renderKey])
  async function submit(action: TypeAction) {
    if (blocked) return
    stop()
    wait(true)
    let changed = false
    const ok = await confirm((draft) => {
      changed = work(draft, tray, raw, action)
    })
    wait(false)
    warn(ok && !changed ? '字盘进度已更新，请核对当前活字。' : '')
    return ok && changed
  }
  return (
    <section className="workbench">
      <header>
        <span>
          {dayLabel(day)}第 {index + 1} 盘
        </span>
        <h1>
          {!s
            ? '拣四枚活字'
            : stage === 'cast'
              ? '把字嵌进句子'
              : stage === 'read'
                ? '填写整词读音'
                : stage === 'filed'
                  ? '四个词已练完'
                  : '这盘已排好'}
        </h1>
      </header>
      {problem && <p role="alert">{problem}</p>}
      {!s ? (
        <>
          <div className="set-of-four" lang="ja">
            {tray.sorts.map((v) => (
              <span className="type-block" key={v.glyph}>
                <b>{v.glyph}</b>
              </span>
            ))}
          </div>
          <p>看句子，听读音，选出缺的字。四枚活字会一直留在盘里。</p>
          <button
            className="btn primary"
            disabled={blocked}
            onClick={() => void submit({ type: 'begin', seed: newSeed() })}
          >
            开始排字
            <ArrowRight />
          </button>
        </>
      ) : stage === 'cast' || stage === 'read' ? (
        <Practice
          key={renderKey}
          tray={tray}
          s={s}
          typing={stage === 'read'}
          submit={submit}
          blocked={blocked}
        />
      ) : (
        <>
          <p className="type-marks">
            首次排对 {s.completed.slice(0, 4).filter((r) => r.firstHit).length}/4 枚
            {stage === 'filed'
              ? '，独立写对 ' + s.completed.slice(4).filter((r) => r.firstHit).length + '/4 个词的读音'
              : ''}
          </p>
          {stage === 'dry' && (
            <p className="type-until">
              <Clock3 />
              {when.format(s.printedAt! + caseDay)} 后可写读音
            </p>
          )}
          {next != null ? (
            <button className="btn primary" onClick={() => go(casePath(day, next))}>
              去第 {next + 1} 盘<ArrowRight />
            </button>
          ) : (
            <button
              className="btn primary"
              onClick={() => go(day < 100 ? casePath(day + 1) : casePath(100))}
            >
              {day < 100 ? '去下一站' : '回到活字房'}
              <ArrowRight />
            </button>
          )}
          <div className="proof-lines">
            {s.completed.slice(0, 4).map((r, i) => {
              const sort = promptAt(tray, s, i)
              const answer = s.completed
                .slice(4)
                .find((_, j) => promptAt(tray, s, j + 4).glyph === sort.glyph)
              return (
                <article key={i}>
                  <small>
                    {r.firstHit ? '首次排对' : '排字时选过「' + r.first + '」'}
                    {answer &&
                      (answer.firstHit
                        ? '，独立写对读音'
                        : answer.assisted
                          ? '，看过提示'
                          : '，首次写成「' + answer.first + '」')}
                  </small>
                  <Word item={sort} />
                </article>
              )
            })}
          </div>
          <button className="link" onClick={() => go('office/' + day)}>
            <Mail />
            去小邮局投信
          </button>
        </>
      )}
    </section>
  )
}

type ActionProps = {
  tray: Tray
  s: TypeRecord
  typing: boolean
  blocked: boolean
  submit: (a: TypeAction) => Promise<boolean | undefined>
}

function Practice({ tray, s, typing, blocked, submit }: ActionProps) {
  const [input, setInput] = useState('')
  const [hint, warning] = useState('')
  const el = useRef<HTMLInputElement>(null)
  const order = s.completed.length
  const item = promptAt(tray, s)
  const { glyph, word: w } = item
  const [before, after] = w.example.split(w.term)
  const [left, right] = w.term.split(glyph)
  const old = s.current
  const shown = !!old || s.help
  const entry = useActionView(s.solved ? 'solved' : old ? 'wrong' : s.help ? 'aided' : false)
  function inputChange(value: string) {
    warning('')
    setInput(value)
  }
  function answer() {
    const value = reading(input)
    if (!/^[ぁ-ゖー]{1,24}$/u.test(value)) {
      warning('用假名填写，罗马音可先转为平假名。')
      return
    }
    if (value === old?.last) {
      warning('和上次的答案一样。请检查小假名、长音和促音。')
      return
    }
    el.current?.blur()
    void submit({ type: 'spell', value })
  }
  return (
    <>
      <div className="type-line">
        <span>{typing ? '隔日复习' : '看句拣字'}</span>
        <span>第 {(order % 4) + 1}/4 题</span>
      </div>
      <blockquote className="printing-line" lang="ja">
        {before}
        <strong>
          {left}
          {typing || s.solved ? (
            glyph
          ) : (
            <span className="type-space" aria-label="待填的字">
              □
            </span>
          )}
          {right}
        </strong>
        {after}
      </blockquote>
      {s.solved ? (
        <div ref={entry} className="word-printed">
          <p className="ink-answer" role="status">
            <Check />
            {old?.tries === 1 ? (typing ? '读音正确' : '选字正确') : '已订正'}
          </p>
          {typing && old?.last !== w.reading && (
            <p>
              「{old?.last}」也可以。这句范读念作「{w.reading}」。
            </p>
          )}
          <Word item={item} />
          <button
            className="btn primary"
            disabled={blocked}
            onClick={() => void submit({ type: 'keep' })}
          >
            {order % 4 === 3 ? (typing ? '收好字盘' : '印出这一盘') : '下一枚'}
            <ArrowRight />
          </button>
        </div>
      ) : typing ? (
        <form
          className="type-spell"
          onSubmit={(e) => {
            e.preventDefault()
            answer()
          }}
        >
          <p>{w.zh}</p>
          <label htmlFor="spelling">
            写「<b lang="ja">{w.term}</b>」的读音
          </label>
          <input
            ref={el}
            id="spelling"
            value={input}
            lang="ja"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={24}
            disabled={blocked}
            onChange={(e) => inputChange(e.currentTarget.value)}
            placeholder="平假名或片假名"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.nativeEvent.isComposing) e.stopPropagation()
            }}
          />
          <KanaPad value={input} change={inputChange} disabled={blocked} limit={24} />
          <div ref={entry} className="case-submit">
            {hint && <span role="alert">{hint}</span>}
            {old && (
              <p className="wrong-letter" role="status">
                刚才写的是「{old.last}」。本句读「{w.reading}」，再写一次。
              </p>
            )}
            {shown ? (
              <div className="type-aid">
                <span lang="ja">{w.reading}</span>
                <AudioButton text={wordId(w)} label="听词音" />
              </div>
            ) : (
              <button
                type="button"
                className="link"
                disabled={blocked}
                onClick={() => void submit({ type: 'help' })}
              >
                看读音（记为使用提示）
              </button>
            )}
            <button type="submit" className="btn primary" disabled={blocked || !input.trim()}>
              核对读音
              <ArrowRight />
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="type-aid">
            <span lang="ja">{w.reading}</span>
            <AudioButton text={wordId(w)} label="听词音" />
          </div>
          <div className="set-of-four" role="group" aria-label="选择活字">
            {pieces(tray, s).map((piece) => (
              <button
                key={piece.glyph}
                type="button"
                className="type-block"
                lang="ja"
                disabled={blocked || old?.last === piece.glyph}
                aria-pressed={old?.last === piece.glyph}
                onClick={() => void submit({ type: 'set', value: piece.glyph })}
              >
                <b>{piece.glyph}</b>
              </button>
            ))}
          </div>
          <div ref={entry} aria-live="polite">
            {old ? (
              <p className="wrong-letter">
                「{old.last}」没对上。这个词的意思是“{w.zh}”，试试别的字。
              </p>
            ) : (
              <small>点一枚活字，补上方框里的字。</small>
            )}
          </div>
        </>
      )}
    </>
  )
}

function Word({ item }: { item: Sort }) {
  const { p, save, open, locked } = useApp()
  const w = item.word
  const cue = wordCue(w, w.day)
  const id = cue.id
  const saved = p.items[id]
  const keep = () => {
    if (saved) open('收藏', w.term)
    else save({ id, kind: '单词', day: w.day, front: cue.front, back: cue.back, audio: cue.audio }, cue)
  }
  return (
    <div className="type-word">
      <div className="type-pron">
        <span className="type-block" lang="ja">
          <b>{item.glyph}</b>
        </span>
        <div>
          <strong lang="ja">{w.term}</strong>
          <p lang="ja">{w.reading}</p>
        </div>
        <AudioButton text={wordId(w)} label="听词音" icon speed={p.speed} />
      </div>
      <p>{w.zh}</p>
      <p lang="ja">{w.example}</p>
      <div className="type-links">
        <AudioButton text={w.example} label="听例句" speed={p.speed} />
        <button type="button" disabled={locked && !saved} className="link" onClick={keep}>
          {saved ? <List /> : <Bookmark />}
          {saved ? '查看收藏' : '收藏并加入复习'}
        </button>
      </div>
    </div>
  )
}
