import { useEffect, useState, useRef } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Headphones,
  PenLine,
  Shuffle,
  Volume2,
  X,
} from 'lucide-react'
import { kana, kanaByGlyph, listeningPairs, type Kana as Glyph } from '../data/kana'
import { InkPad } from '../ui/InkPad'
import { AudioButton } from '../ui/AudioButton'
import { play, stop } from '../lib/voice'
import './kana.css'

type Mode = '认读' | '手写' | '辨形' | '辨音' | '看板'
export type KanaResult = {
  id: string
  kind: Mode
  prompt: string
  answer: string
  given: string
  ok: boolean
  why: string
}
type Props = {
  initial: string
  lastKata?: boolean
  progress: Record<string, string[]>
  choose: (glyph: string) => void
  record: (result: KanaResult) => void
  begin: () => void
}
const cats = ['清音与拨音', '浊音与半浊音', '拗音', '特殊拍']
function category(g: Glyph) {
  return g.group === '清音' || g.group === '拨音'
    ? 0
    : g.group === '拗音'
      ? 2
      : g.group === '特殊拍'
        ? 3
        : 1
}
function shuffled<T>(list: T[]) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
function card(item: Glyph, mode: Mode, pairIndex: number) {
  const { glyph, romaji, tip, near, use } = item
  if (mode === '辨音') {
    const [a, b, mean, hint] = listeningPairs[pairIndex % listeningPairs.length]
    const sound = Math.random() < 0.5 ? a : b
    return {
      prompt: '听到的是哪个词？',
      sound,
      answer: sound,
      list: shuffled([a, b]),
      why: a + ' / ' + b + '　' + mean + '。' + hint,
    }
  }
  if (mode === '看板') {
    const [sign, meaning] = use.split('｜')
    const correct = meaning.split(' · ')[0]
    const others = shuffled(
      [
        ...new Set(kana.filter((c) => c.use !== use).map((c) => c.use.split('｜')[1].split(' · ')[0])),
      ].filter((c) => c !== correct),
    )
    return {
      prompt: sign,
      sound: sign,
      answer: correct,
      list: shuffled([correct, ...others.slice(0, 2)]),
      why: meaning,
    }
  }
  const alternatives = shuffled(
    kana.filter(
      (c) =>
        c.glyph !== glyph &&
        c.romaji !== romaji &&
        c.sound !== item.sound &&
        c.group === item.group &&
        isKata(c.glyph) === isKata(glyph),
    ),
  ).map((c) => c.glyph)
  const choices = [...new Set([glyph, near, ...alternatives])].filter(
    (s) => s === glyph || mode === '辨形' || kanaByGlyph.get(s)?.sound !== item.sound,
  )
  const prompt =
    mode === '辨形'
      ? '字形提示　' + tip
      : romaji === 'wo'
        ? '哪个假名通常用 wo 输入，常作宾语助词？'
        : item.group === '特殊拍'
          ? '哪个字形表示' + romaji + '？'
          : '哪个字读 ' + romaji + '？'
  return {
    prompt,
    answer: glyph,
    list: shuffled(choices.slice(0, mode === '辨形' ? 2 : 3)),
    why:
      glyph +
      '（' +
      romaji +
      '）' +
      tip +
      '。' +
      (kanaByGlyph.has(near) ? near + '　' + kanaByGlyph.get(near)!.tip : '留意字形大小和拍数。'),
    sound: item.sound,
  }
}
const isKata = (s: string) => /^[ァ-ヺ]/.test(s)
const modes: Mode[] = ['认读', '手写', '辨形', '辨音', '看板']

export function KanaPage({ initial, lastKata, progress, choose, record, begin }: Props) {
  const [item, setItem] = useState(kanaByGlyph.get(initial) || kana[0])
  const [mode, setMode] = useState<Mode>('认读'),
    [attempt, setAttempt] = useState(false)
  const [pairIndex, setPair] = useState(0)
  const [challenge, setCard] = useState(() => card(item, '认读', 0))
  const [given, setGiven] = useState('')
  const stage = useRef<HTMLElement>(null)
  const [lastScript, setLastScript] = useState(lastKata ?? isKata(item.glyph))
  const cat = category(item),
    kat = item.glyph === 'ー' ? lastScript : isKata(item.glyph)
  const series = kana.filter((c) => category(c) === cat && (isKata(c.glyph) === kat || c.glyph === 'ー'))
  const page = kana.filter((c) => isKata(c.glyph) === kat || c.glyph === 'ー')
  const pos = page.indexOf(item)
  useEffect(() => () => stop(), [])
  const learned = (s: string) => progress[s]?.some((m) => ['手写', '认读', '辨形'].includes(m))
  const count = kana.filter((c) => learned(c.glyph)).length
  function change(next: Glyph, lesson: Mode = '认读', practice = lesson !== '认读', idx = pairIndex) {
    if (next.glyph !== 'ー') setLastScript(isKata(next.glyph))
    stop()
    setAttempt(practice)
    setMode(lesson)
    setItem(next)
    choose(next.glyph)
    const challenge = card(next, lesson, idx)
    setCard(challenge)
    setGiven('')
    setPair(idx)
    if (lesson === '辨音') void play(challenge.sound)
  }
  function focusStage() {
    if (innerWidth < 850) stage.current?.scrollIntoView({ block: 'start' })
  }
  function advance() {
    if (mode === '辨音') {
      change(item, mode, true, (pairIndex + 1) % listeningPairs.length)
      return
    }
    let next = page[(pos + 1) % page.length]
    if (mode === '看板') next = page.slice(pos + 1).find((c) => c.row !== item.row) || page[0]
    change(next, mode, mode === '看板' || mode === '辨形')
  }
  function answer(a: string) {
    if (given) return
    setGiven(a)
    record({
      id: item.glyph,
      kind: mode,
      prompt: challenge.prompt,
      answer: challenge.answer,
      given: a,
      ok: a === challenge.answer,
      why: challenge.why,
    })
  }
  const done = given === challenge.answer
  const title = kat ? '片假名' : '平假名'
  const row = series.filter((c) => c.row === item.row)
  return (
    <div className={'kana-page' + (cat === 3 ? ' rhythm' : '')}>
      <div className="page-title">
        <div>
          <h1>五十音</h1>
        </div>
        <button className="btn secondary" onClick={begin}>
          去第 01 站 <ArrowRight />
        </button>
      </div>
      <section ref={stage} className="paper kana-work">
        <div className="row split wrap">
          <div className="row">
            <span className="badge">{item.group}</span>
            <span className="muted small">
              {item.glyph === 'ー' ? '长音符' : title}　{pos + 1}/{page.length}
            </span>
          </div>
          <div className="row">
            <button
              className="icon"
              aria-label="上一个假名"
              onClick={() => change(page[(pos + page.length - 1) % page.length])}
            >
              <ChevronLeft />
            </button>
            <button
              className="icon"
              aria-label="下一个假名"
              onClick={() => change(page[(pos + 1) % page.length])}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
        <div className="subtabs" role="group" aria-label="假名练习">
          {modes.map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => change(item, m)}>
              {m === '手写' ? (
                <PenLine />
              ) : m === '辨音' ? (
                <Headphones />
              ) : m === '辨形' ? (
                <Shuffle />
              ) : m === '看板' ? (
                <Compass />
              ) : (
                <Volume2 />
              )}
              {m}
            </button>
          ))}
        </div>
        {!attempt && (
          <div className="kana-card">
            <div className="kana-face">
              <span lang="ja">{item.glyph}</span>
              <div className="row center">
                <b>{item.romaji}</b>
                <AudioButton text={item.sound} label="听发音" icon />
              </div>
              {item.pair !== item.glyph && (
                <button className="link" onClick={() => change(kanaByGlyph.get(item.pair)!)}>
                  {kat ? '平假名' : '片假名'} {item.pair} <ArrowRight />
                </button>
              )}
            </div>
            <div className="kana-how">
              <div>
                <span className="eyebrow">字源</span>
                <strong>
                  {item.source.replace(' · ', '，')} → <span lang="ja">{item.glyph}</span>
                </strong>
              </div>
              <div>
                <span className="eyebrow">记法</span>
                <p>{item.tip}</p>
              </div>
              <div>
                <span className="eyebrow">发音</span>
                <p>{item.mouth}</p>
              </div>
              <button className="link" onClick={() => change(item, '辨形')}>
                对比 {item.glyph} 和 {item.near} <ArrowRight />
              </button>
            </div>
          </div>
        )}
        {mode === '手写' ? (
          <InkPad
            key={item.glyph}
            item={item}
            onDone={(mode) =>
              record({
                id: item.glyph,
                kind: '手写',
                ok: true,
                prompt: mode,
                answer: item.glyph,
                given: item.glyph,
                why: item.tip,
              })
            }
          />
        ) : attempt ? (
          <div className="kana-quiz">
            <small>
              {mode === '看板'
                ? '选出招牌或对话的意思'
                : mode === '辨音'
                  ? `拍数与清浊（第 ${pairIndex + 1}/${listeningPairs.length} 题）`
                  : '凭记忆选一个'}
            </small>
            <h2 lang={mode === '看板' ? 'ja' : 'zh'}>{challenge.prompt}</h2>
            <AudioButton text={challenge.sound} label="播放提示" />
            <div className={`kana-choices ${mode === '看板' ? 'context' : ''}`}>
              {challenge.list.map((a) => (
                <button
                  key={a}
                  disabled={!!given}
                  className={given ? (a === challenge.answer ? 'right' : given === a ? 'wrong' : '') : ''}
                  onClick={() => answer(a)}
                >
                  {a}
                </button>
              ))}
            </div>
            {given && (
              <div className={`feedback ${done ? 'ok' : 'warn'}`} role="status">
                <b>{done ? '答对了' : '正确答案是「' + challenge.answer + '」'}</b>
                <p>{challenge.why}</p>
              </div>
            )}
            {!given && (
              <button className="link" onClick={() => change(item)}>
                <X />
                回看字卡
              </button>
            )}
          </div>
        ) : (
          <div className="kana-context">
            <AudioButton icon text={item.use.split('｜')[0]} />
            <div>
              <b lang="ja">{item.use.split('｜')[0]}</b>
              <p>{item.use.split('｜')[1].replace(' · ', '　')}</p>
            </div>
          </div>
        )}
        <div className="row split kana-footer">
          {!attempt ? (
            <>
              <button className="btn secondary" onClick={() => change(item, '手写')}>
                <PenLine />
                练习手写
              </button>
              <button className="btn primary" onClick={() => change(item, '认读', true)}>
                测测记忆 <ArrowRight />
              </button>
            </>
          ) : (
            <>
              <button className="btn secondary" onClick={() => change(item)}>
                回到认读
              </button>
              {given && !done ? (
                <button className="btn primary" onClick={() => change(item, mode, true)}>
                  再试一次
                </button>
              ) : (
                <button className="btn primary" onClick={advance} disabled={!given && mode !== '手写'}>
                  {mode === '辨音' || mode === '看板' ? '下一题' : '下一个'}
                  <ArrowRight />
                </button>
              )}
            </>
          )}
        </div>
        {row.length > 1 && row.every((c) => learned(c.glyph)) && mode !== '看板' && (
          <button className="link" onClick={() => change(item, '看板')}>
            {item.row} 行已完成，去读看板 <ArrowRight />
          </button>
        )}
      </section>
      <aside className="paper kana-index">
        <div className="row split">
          <h2>假名表</h2>
          <span className="muted small">
            已练 {count}/{kana.length}
          </span>
        </div>
        <progress value={count} max={kana.length} />
        <div className="segments">
          {[false, true].map((k) => (
            <button
              key={String(k)}
              aria-pressed={k === kat}
              onClick={() =>
                change(
                  item.glyph === 'ー'
                    ? kanaByGlyph.get(k ? 'ッ' : 'っ')!
                    : k === kat
                      ? item
                      : kanaByGlyph.get(item.pair)!,
                )
              }
            >
              {k ? '片假名' : '平假名'}
            </button>
          ))}
        </div>
        <div className="row wrap cat-tabs">
          {cats.map((label, i) => (
            <button
              key={label}
              aria-pressed={i === cat}
              onClick={() => change(kana.find((c) => category(c) === i && isKata(c.glyph) === kat)!)}
            >
              {label}
            </button>
          ))}
        </div>
        {attempt && !given && ['认读', '辨形'].includes(mode) ? (
          <div className="feedback ok">
            <p>答完即可对照假名表。</p>
            <button className="link" onClick={() => change(item)}>
              查看字卡
            </button>
          </div>
        ) : (
          <div className="kana-rows">
            {[...new Set(series.map((c) => c.row))].map((r) => (
              <div className={cat === 2 ? 'compact' : ''} key={r}>
                {series
                  .filter((c) => c.row === r)
                  .map((c) => (
                    <button
                      key={c.glyph}
                      aria-pressed={item === c}
                      onClick={() => {
                        change(c)
                        focusStage()
                      }}
                    >
                      <span lang="ja">{c.glyph}</span>
                      <small>{c.romaji}</small>
                      {learned(c.glyph) && (
                        <>
                          <CheckCircle2 size={12} aria-hidden="true" />
                          <span className="visually-hidden">已练</span>
                        </>
                      )}
                    </button>
                  ))}
              </div>
            ))}
          </div>
        )}
        {cat === 3 && !attempt && (
          <Rhythm
            kat={kat}
            quiz={(idx) => {
              change(item, '辨音', true, idx)
              focusStage()
            }}
          />
        )}
      </aside>
    </div>
  )
}
function Rhythm({ kat, quiz }: { kat: boolean; quiz: (i: number) => void }) {
  const group = kat
    ? ([
        ['カップ', '促音', '嘴唇合上一拍', 3],
        ['コーヒー', '长音', '前一拍的元音延长', 5],
        ['パン', '拨音', '鼻音也算一拍', 7],
      ] as const)
    : ([
        ['きって', '促音', '先收住气流一拍', 3],
        ['おばあさん', '长音', '把前面的あ音拉长', 4],
        ['はんこ', '拨音', '单独留一拍给ん', 7],
      ] as const)
  return (
    <section className="rhythm-sheet">
      <h3>听音数拍</h3>
      <p>一格一拍。听的时候轻叩桌面，彩色格也占一拍。</p>
      {group.map(([word, label, note]) => (
        <div className="rhythm-word" key={word}>
          <div>
            <b>{label}</b>
            <small>{note}</small>
          </div>
          <div className="beat-grid" lang="ja">
            {[...word].map((glyph, i) => (
              <span
                key={i}
                className={
                  'ッっーンん'.includes(glyph) || (word === 'おばあさん' && i === 2) ? 'pulse' : ''
                }
              >
                {glyph}
              </span>
            ))}
          </div>
          <AudioButton icon text={word} label={'听' + word} />
        </div>
      ))}
      <button className="link" onClick={() => quiz(kat ? 5 : 3)}>
        <Headphones />
        听听一拍之差 <ArrowRight />
      </button>
    </section>
  )
}
