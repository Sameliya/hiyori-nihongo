import { activityLabel } from '../lib/feedbackLabels'
import { ArrowRight, Check, CornerDownRight, RotateCcw, X } from 'lucide-react'
import { cx } from '../lib/app'
import { shuffle } from '../lib/exam'
import { arrangement, entryValue, legalBoard, type Beat } from './boards'
import type { Action, Session } from './session'
import { useBoardResubmit } from '../encounter/resubmit'
import './board.css'
import { ObjectBoard, objectGuide } from './Objects'

const modes = {
  pick: ['选一个做法', '决定'],
  quote: ['点出一句原话', '标出'],
  say: ['按说话顺序点选词块', '说给对方听'],
  order: ['按顺序点选纸条', '按这个顺序办'],
  match: ['按空格顺序放好标签', '确认安排'],
  dial: ['逐行调整', '确认记录'],
  pack: ['选出所有符合条件的物件', '就带这些'],
} as const
const language = (t: string) => (/[ぁ-ヺ]/.test(t) ? 'ja' : 'zh-CN')
export function Board({
  b,
  day,
  disabled,
  s,
  send: dispatch,
}: {
  b: Beat
  day?: number
  disabled: boolean
  s: Session
  send: (a: Action) => void
}) {
  const { allowed, dialog, send } = useBoardResubmit(day, s, b, dispatch)
  const seed = s.seed + s.history.length * 97
  const ink = arrangement(b, s.current.ink)
  const locked =
    disabled || !legalBoard(b, ink, true) || (!allowed && entryValue(b, ink) === s.current.last)
  const [standard, verb] = modes[b.mode]
  const { mode } = b
  const guide = objectGuide(day, mode)
  const instruction = guide || standard
  const objects =
    guide && day ? (
      <ObjectBoard
        day={day}
        b={b}
        guide={guide}
        disabled={disabled}
        ink={ink}
        last={s.current.last}
        allowRepeat={allowed}
        seed={seed}
        send={send}
      />
    ) : null
  if (objects && mode === 'pick')
    return (
      <>
        {objects}
        {dialog}
      </>
    )
  if (mode === 'pick' || mode === 'quote')
    return (
      <>
        <div
          role="group"
          aria-label={instruction}
          className={cx('decisions', mode === 'quote' && 'quotations')}
        >
          {shuffle(b.items.length, seed).map((i) => (
            <button
              key={i}
              lang={language(b.items[i])}
              disabled={disabled || (!allowed && b.items[i] === s.current.last)}
              className={cx('decision', b.items[i] === s.current.last && 'tried')}
              onClick={() => send({ type: 'answer', value: b.items[i] })}
            >
              {activityLabel(b.items[i])}
            </button>
          ))}
        </div>
        {dialog}
      </>
    )
  const capacity =
    (mode === 'order' || mode === 'say' || mode === 'match') && ink.length >= b.answer.length
  const slots = mode === 'match' ? b.slots : undefined
  return (
    <section className={'mission-board board-' + mode} aria-label={instruction}>
      <div className="board-caption">
        <span>{instruction}</span>
        <button onClick={() => send({ type: 'reset' })} disabled={disabled || ink.every((v) => v === -1)}>
          <RotateCcw size={15} /> 重置
        </button>
      </div>
      {objects ||
        (mode === 'dial' ? (
          b.dials.map(([name, ...options], row) => (
            <div key={row} className="dial-row" role="group" aria-label={name}>
              <strong>{name}</strong>
              <div>
                {shuffle(options.length, seed + row * 37).map((value) => (
                  <button
                    key={value}
                    disabled={disabled}
                    aria-pressed={ink[row] === value}
                    lang={language(options[value])}
                    onClick={() => send({ type: 'dial', row, value })}
                  >
                    {options[value]}
                  </button>
                ))}
              </div>
            </div>
          ))
        ) : (
          <>
            {mode === 'say' ? (
              <div className="word-tray" aria-live="polite" lang="ja">
                {ink.map((i) => (
                  <button
                    key={i}
                    disabled={disabled}
                    aria-label={'取回' + activityLabel(b.items[i])}
                    onClick={() => send({ type: 'tile', index: i })}
                  >
                    {activityLabel(b.items[i])}
                  </button>
                ))}
                {!capacity && (
                  <span className="empty-slip" aria-label="空位">
                    　
                  </span>
                )}
              </div>
            ) : mode === 'order' || mode === 'match' ? (
              <ol className="slot-tray" aria-live="polite">
                {b.answer.map((_, pos) => {
                  const i = ink[pos]
                  return (
                    <li key={pos} className={cx(pos === ink.length && 'slot-next')}>
                      <span>{slots ? slots[pos] : pos + 1}</span>
                      {i == null ? (
                        <div>
                          {pos === ink.length ? (
                            <>
                              <CornerDownRight size={14} /> 放在这里
                            </>
                          ) : (
                            '　'
                          )}
                        </div>
                      ) : (
                        <button
                          disabled={disabled}
                          aria-label={'取回' + activityLabel(b.items[i])}
                          onClick={() => send({ type: 'tile', index: i })}
                        >
                          <span lang={language(b.items[i])}>{activityLabel(b.items[i])}</span>
                          <X size={14} />
                        </button>
                      )}
                    </li>
                  )
                })}
              </ol>
            ) : null}
            <div
              className="piece-bank"
              role="group"
              aria-label={mode === 'say' ? '词块' : mode === 'match' ? '标签' : '纸条'}
            >
              {shuffle(b.items.length, seed).map((i) => (
                <button
                  key={i}
                  lang={language(b.items[i])}
                  aria-pressed={ink.includes(i)}
                  onClick={() => send({ type: 'tile', index: i })}
                  disabled={disabled || (!!capacity && !ink.includes(i))}
                >
                  {ink.includes(i) &&
                    (mode === 'pack' ? (
                      <Check size={16} />
                    ) : (
                      <small aria-hidden="true">{ink.indexOf(i) + 1}</small>
                    ))}
                  {activityLabel(b.items[i])}
                </button>
              ))}
            </div>
            {mode !== 'pack' && (
              <small className="board-tip">
                {ink.length} / {b.answer.length}　再点一次可取回
              </small>
            )}
          </>
        ))}
      <button
        className="btn primary board-submit"
        disabled={locked}
        onClick={() => send({ type: 'deliver' })}
      >
        {verb} <ArrowRight size={18} />
      </button>
      {dialog}
    </section>
  )
}
