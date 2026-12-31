import { Fragment, useEffect, useRef, useState } from 'react'
import { ArrowRight, Headphones, Paperclip, Square } from 'lucide-react'
import { useApp } from '../lib/app'
import { play, stop, useAudio } from '../lib/voice'
import { shuffle } from '../lib/exam'
import { AudioButton } from '../ui/AudioButton'
import { folio, type Headline } from './lineup'
import { quotes, canJudge, clip, firstLabel, fragments, issueSeed, type Send } from './engine'
import type { Assignment } from './schema'
import type { Dispatch } from './types'

type Submit = { data: Dispatch; row?: Assignment; send: Send; blocked: boolean }

function Listening({ data, row, send, blocked, entry }: Submit & { entry: Headline }) {
  const request = useRef(0)
  const active = useAudio() === clip(data.id)
  const [error, note] = useState('')
  const version = row?.rev ?? 0
  function cancel() {
    request.current++
    stop()
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) cancel()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      cancel()
    }
  }, [])
  async function hear() {
    if (active) {
      cancel()
      return
    }
    const id = ++request.current
    note('')
    let started: Promise<boolean> | undefined
    await play(clip(data.id), {
      speed: 1,
      started: () => {
        if (id !== request.current || started) return
        started = send({ type: 'started' }, version)
        void started.then((ok) => {
          if (!ok && id === request.current) cancel()
        })
      },
      end: async () => {
        if (!started || !(await started) || id !== request.current) return
        await send({ type: 'heard' }, version + 1)
      },
      failed: () => {
        if (id === request.current) note('这段录音暂时无法读取。可以联网重试，或看原稿继续。')
      },
    })
  }
  return (
    <div className="stack ed-listen">
      {entry.recorded ? (
        <button
          type="button"
          className="btn secondary"
          disabled={blocked && !active}
          onClick={() => void hear()}
        >
          {active ? <Square /> : <Headphones />}
          {active ? '停止播放' : row?.listens ? '再听一遍' : '听来稿'}
        </button>
      ) : (
        <small>本稿暂时只有文字。看稿作答记为使用辅助，不计听力成绩。</small>
      )}
      {entry.recorded && (
        <small role="status">
          {active
            ? '正在播放，听完后可作答'
            : row?.text
              ? '已看原稿'
              : row?.heard
                ? '已听完 ' + row.heard + ' 遍。重听或看原稿会记为使用辅助。'
                : '首听需一次听完。中途停止后再听、重听或看稿都记为使用辅助。'}
        </small>
      )}
      {!row?.text && (
        <button
          type="button"
          className="link"
          disabled={blocked}
          onClick={() => {
            cancel()
            void send({ type: 'text' })
          }}
        >
          看原稿
        </button>
      )}
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
    </div>
  )
}

function Options({
  data,
  selected,
  disabled,
  select,
  wrong,
}: {
  data: Dispatch
  selected?: number
  disabled: boolean
  select: (v: number) => void
  wrong?: number[]
}) {
  const { p } = useApp()
  return (
    <div className="ed-options" role="group" aria-label="核稿选项">
      {shuffle(4, issueSeed(p, data.id)).map((value, i) => (
        <button
          type="button"
          key={value}
          disabled={disabled || wrong?.includes(value)}
          aria-pressed={selected === value}
          onClick={() => select(value)}
        >
          <span>{String.fromCharCode(65 + i)}</span>
          <span lang="ja">{data.options[value]}</span>
        </button>
      ))}
    </div>
  )
}

export function Judgment({ data, row, send, blocked, entry }: Submit & { entry: Headline }) {
  const active = useAudio() === clip(data.id)
  const allowed = canJudge(data, row)
  return (
    <>
      <p>{data.scene}</p>
      {data.mode === 'listen' && (
        <Listening data={data} row={row} send={send} blocked={blocked} entry={entry} />
      )}
      {(data.mode === 'read' || row?.text) && (
        <p className="ed-text" lang="ja">
          {data.passage}
        </p>
      )}
      <h2 lang="ja">{data.ask}</h2>
      {allowed && (
        <>
          <Options
            data={data}
            selected={row?.pencil}
            disabled={blocked || active}
            select={(choice) => void send({ type: 'select', choice })}
          />
          <button
            type="button"
            className="btn primary"
            disabled={blocked || active || row?.pencil === undefined}
            onClick={() => void send({ type: 'submit' })}
          >
            提交答案
            <ArrowRight />
          </button>
        </>
      )}
    </>
  )
}

export function Quote({ data, row, send, blocked }: Submit & { row: Assignment }) {
  const evidence = fragments(data)
  const [selected, pick] = useState<number[]>([])
  const required = 1 + (data.corroboration?.length ?? 0)
  const [line, also] = [...selected].sort((a, b) => a - b)
  const repeated = !!row.proof && row.proof.last === line && row.proof.lastAlso === also
  const submit = () => {
    if (selected.length === required && !repeated) void send({ type: 'cite', line, also })
  }
  return (
    <>
      <p className={row.first!.hit ? 'good' : 'warning'}>
        {row.first!.hit
          ? '主编同意你的判断。请从原文中选出依据。'
          : '主编退回了这句。先找出原文依据，再修改答案。'}
      </p>
      <h2 lang="ja">{data.evidenceAsk ?? data.ask}</h2>
      {required === 2 && <small>选两处原话，顺序不限（已选 {selected.length}/2）</small>}
      <blockquote className="ed-attempt">
        <small>首次选择</small>
        <p lang="ja">{data.options[row.first!.pick]}</p>
      </blockquote>
      <div className="ed-quotes" role="group" aria-label="选择原文依据">
        {evidence.map((line, i) => (
          <button
            type="button"
            key={i}
            disabled={blocked || (required === 1 && row.proof?.last === i)}
            aria-pressed={selected.includes(i)}
            onClick={() =>
              pick((old) => (old.includes(i) ? old.filter((v) => v !== i) : [...old, i].slice(-required)))
            }
          >
            <span>{folio(i + 1)}</span>
            <span lang="ja">{line.text}</span>
          </button>
        ))}
      </div>
      {row.proof && (
        <p role="status" className="warning">
          {row.proof.lastAlso === undefined
            ? '第 ' + (row.proof.last + 1) + ' 处还不足以支持结论。'
            : '第 ' + (row.proof.last + 1) + ' 和 ' + (row.proof.lastAlso + 1) + ' 处未能同时支持结论。'}
          再换一处，或请主编圈出关键句。
        </p>
      )}
      <button
        type="button"
        className="btn primary"
        disabled={blocked || selected.length !== required || repeated}
        onClick={submit}
      >
        <Paperclip />
        确认引文
      </button>
      {row.proof && (
        <button
          type="button"
          className="link"
          disabled={blocked}
          onClick={() => void send({ type: 'reveal' })}
        >
          请主编圈出原话
        </button>
      )}
    </>
  )
}

export function Amend({ data, row, send, blocked }: Submit & { row: Assignment }) {
  const [selected, pick] = useState<number>()
  const wrong = [row.first!.pick]
  if (row.revision !== undefined) wrong.push(row.revision)
  return (
    <>
      <p>已找到原文依据。改好这一处就能签发，首次选择会保留。</p>
      <blockquote className="ed-attempt">
        <small>已核对的引文</small>
        {quotes(data).map(({ start, quote }) => (
          <p lang="ja" key={start}>
            {quote}
          </p>
        ))}
      </blockquote>
      <h2 lang="ja">{data.ask}</h2>
      <Options data={data} selected={selected} disabled={blocked} select={pick} wrong={wrong} />
      {row.revision !== undefined && (
        <p className="warning" role="status">
          还有出入。{data.why}
        </p>
      )}
      <button
        type="button"
        disabled={blocked || selected === undefined || wrong.includes(selected)}
        className="btn primary"
        onClick={() => {
          if (selected !== undefined) void send({ type: 'amend', choice: selected })
        }}
      >
        提交改稿
        <ArrowRight />
      </button>
    </>
  )
}

export function Byline({ data, row, recorded }: { data: Dispatch; row: Assignment; recorded: boolean }) {
  const highlights = quotes(data)
  return (
    <>
      <div className="ed-stamp">
        <b>{firstLabel(data, row)}</b>
        <span>
          {row.proof!.shown ? '主编已圈出引文' : row.proof!.count > 1 ? '已重选引文' : '引文首次选对'}
        </span>
      </div>
      <p lang="ja" className="ed-text">
        {highlights.map(({ start, quote }, i) => (
          <Fragment key={start}>
            {data.passage.slice(i ? highlights[i - 1].end : 0, start)}
            <mark>{quote}</mark>
          </Fragment>
        ))}
        {data.passage.slice(highlights.at(-1)!.end)}
      </p>
      <h2 lang="ja">{data.ask}</h2>
      {!row.first!.hit && (
        <p className="ed-was">
          首次选择　<span lang="ja">{data.options[row.first!.pick]}</span>
        </p>
      )}
      <p className="ed-signed good">
        签发稿　<span lang="ja">{data.options[data.key]}</span>
      </p>
      <p>{data.why}</p>
      {data.mode === 'listen' && recorded && <AudioButton text={clip(data.id)} label="再听原话" />}
    </>
  )
}
