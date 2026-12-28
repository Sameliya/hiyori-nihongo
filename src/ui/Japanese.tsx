import { sampleReading } from '../lib/resources'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { Bookmark, Check, Languages } from 'lucide-react'
import { useApp } from '../lib/app'
import { type Word, wordId, lessons, region } from '../lib/course'
import { matchSegment, segments, mora, high, romaji } from '../lib/japanese'
import { readingGroups, rubyUnits, paragraphStarts } from '../lib/typesetting'
import { AudioButton } from './AudioButton'

export function Japanese({
  text,
  show,
  className = '',
  interactive = true,
  day,
  paragraphs,
}: {
  text: string
  show?: boolean
  className?: string
  interactive?: boolean
  day?: number
  paragraphs?: number[]
}) {
  const { p, open } = useApp()
  const active = show ?? p.furigana
  const selectedDay = day || p.day
  const d = lessons[selectedDay - 1]
  const [selected, move] = useState(-1)
  const tokens = readingGroups(segments(text))
  const starts = paragraphs ? paragraphStarts(text, paragraphs) : null
  let offset = 0
  const indices = tokens.flatMap(([s], i) => (/[一-龯々ぁ-んァ-ヺ]/.test(s) ? [i] : []))
  return (
    <span
      lang="ja"
      className={'japanese ' + className + (p.drafts['display:words'] === 'on' ? ' mark-saved' : '')}
      tabIndex={interactive ? 0 : undefined}
      onBlur={() => move(-1)}
      onKeyDown={(e) => {
        if (!interactive || !indices.length) return
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault()
          move(
            (selected + (e.key === 'ArrowRight' ? 1 : selected < 0 ? 0 : -1) + indices.length) %
              indices.length,
          )
        } else if (e.key === 'Enter' && selected >= 0) {
          e.preventDefault()
          const token = tokens[indices[selected]]
          open('词典', matchSegment(token, d)?.term || token[2] || token[0], text, selectedDay)
        }
      }}
    >
      {tokens.map((token, i) => {
        const [raw, reading, lemma] = token
        const newParagraph = starts?.has(offset)
        offset += raw.length
        const word = matchSegment(token, d)
        const lookup = word?.term || lemma || raw
        let child: ReactNode = raw
        if (active && reading && /[一-龯々]/.test(raw)) {
          child = <Pronounced term={raw} reading={reading} />
        }
        const key = raw + i
        const br = newParagraph ? <span className="paragraph-break" aria-hidden /> : null
        if (!interactive || !/[一-龯々ぁ-んァ-ヺ]/.test(raw))
          return (
            <Fragment key={key}>
              {br}
              {child}
            </Fragment>
          )
        const trigger = () => {
          if (window.getSelection()?.isCollapsed !== false) open('词典', lookup, text, selectedDay)
        }
        return (
          <Fragment key={key}>
            {br}
            <span
              role="button"
              data-word={lookup}
              className={
                (word && !word.ref && !word.supplement ? 'token known' : 'token') +
                (word && p.items['word:' + wordId(word)] ? ' saved' : '') +
                (indices[selected] === i ? ' highlighted' : '')
              }
              onClick={trigger}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  trigger()
                }
              }}
            >
              {child}
            </span>
          </Fragment>
        )
      })}
    </span>
  )
}
export function Pronounced({ term, reading }: { term: string; reading: string }) {
  return (
    <>
      {rubyUnits(term, reading).map((piece, i) => {
        const yomi = piece.reading
        if (!yomi) return <Fragment key={i}>{piece.base}</Fragment>
        // Some readings need 2.5–3 kana per base. Keep the kanji at their natural
        // advance; only the phonetic gloss is condensed and never below 76% width.
        const ratio = Math.max(0.76, Math.min(1, piece.base.length / (0.48 * yomi.length)))
        return (
          <ruby key={i}>
            <span className="ruby-base">{piece.base}</span>
            <rt>
              {ratio === 1 ? (
                yomi
              ) : (
                <span className="yomi-rail" style={{ width: ratio * yomi.length + 'em' }}>
                  <span style={{ transform: 'scaleX(' + ratio + ')' }}>{yomi}</span>
                </span>
              )}
            </rt>
          </ruby>
        )
      })}
    </>
  )
}
export function TeachingText({ text, day }: { text: string; day: number }) {
  if (day > 15) return <>{text}</>
  if (segments(text).some((t) => t[1]))
    return <Japanese text={text} day={day} className="in-note" interactive={false} />
  return (
    <>
      {text.split(/(「[^」]+」)/g).map((s, i) => {
        if (!s.startsWith('「')) return s
        const inner = s.slice(1, -1)
        return (
          <Fragment key={i}>
            「<Japanese text={inner} className="in-note" day={day} interactive={false} />」
          </Fragment>
        )
      })}
    </>
  )
}
export function SavedToggle() {
  const { p, draft } = useApp()
  const enabled = p.drafts['display:words'] === 'on'
  return (
    <button
      className="chip"
      aria-pressed={enabled}
      onClick={() => draft('display:words', enabled ? 'off' : 'on')}
      title="标出已加入生词本的词"
    >
      <Bookmark />
      高亮生词
    </button>
  )
}
export function RubyToggle() {
  const { p, commit } = useApp()
  return (
    <button
      className="chip"
      aria-pressed={p.furigana}
      onClick={() =>
        commit((s) => {
          s.furigana = !s.furigana
        })
      }
    >
      <Languages />
      注音{p.furigana ? '开' : '关'}
    </button>
  )
}
export function Pitch({ w }: { w: Word }) {
  const arr = mora(w.reading),
    accent = w.accent
  if (w.pos === '平假名' || w.pos === '片假名')
    return <span className="small muted">{w.reading} · 假名字音</span>
  if (accent == null)
    return (
      <span className="muted small">
        {w.reading} · {w.ref ? '调型待核' : '调型待核'}
      </span>
    )
  return (
    <span className="pitch" title="东京式单说调型。上横线代表高拍，短竖表示接下来下降。0 表示没有降核。">
      <span lang="ja">
        {arr.map((m, i) => (
          <span key={i} className={high(i, accent) ? 'high' : 'low'}>
            {m}
            {accent === i + 1 && <i />}
          </span>
        ))}
      </span>
      <b>
        {accent} 型{w.term === '喫茶店' && accent === 0 ? '（也读 3 型）' : ''}
      </b>
    </span>
  )
}
const names: Record<string, string> = {
  名: '名词',
  代: '代词',
  感: '感叹词',
  副: '副词',
  接: '接续词',
  五段自: '五段自动词',
  五段他: '五段他动词',
  一段自: '一段自动词',
  一段他: '一段他动词',
  サ变他: 'する他动词',
  サ变自: 'する自动词',
  サ变自他: 'する自他动词',
  な形: 'な形容词',
  い形: 'い形容词',
  カ变自: 'カ变自动词',
  サ变: 'する动词',
  专名: '专有名词',
}
export function WordCard({ w, details = true }: { w: Word; details?: boolean }) {
  const { p, bookmark, open } = useApp()
  const chosen = !!p.items['word:' + wordId(w)]
  const [, refresh] = useState(false)
  useEffect(() => {
    if (
      !details ||
      !p.furigana ||
      !w.example ||
      !/[一-龯々]/.test(w.example) ||
      segments(w.example).some((part) => part[1]) ||
      (w.ref && !w.edited)
    )
      return
    let live = true
    void sampleReading(w.example)
      .then(() => {
        if (live) refresh(true)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [w, details, p.furigana])
  return (
    <article className="word-card">
      <div className="word-heading">
        <div className="word-term">
          <strong lang="ja">
            {p.furigana && w.day > 0 && w.day <= 15 && /[一-龯々]/.test(w.term) ? (
              <Pronounced term={w.term} reading={w.reading} />
            ) : (
              w.term
            )}
          </strong>
          <Pitch w={w} />
        </div>
        <span className="word-actions">
          <AudioButton icon text={wordId(w)} label={'朗读' + w.term} />
          <button
            className="icon"
            aria-label={chosen ? '已加入生词本' : '加入生词本'}
            title={chosen ? '已在生词本' : '加入生词本及复习'}
            onClick={() => (chosen ? open('收藏', w.term) : bookmark(w))}
          >
            {chosen ? <Check className="good" /> : <Bookmark />}
          </button>
        </span>
      </div>
      <div className="word-detail">
        <span className="badge teal">
          {w.edited
            ? '日和编写'
            : w.ref
              ? '扩展词典'
              : (w.supplement ? '语境 · ' : '') + region(w.day).level}
        </span>
        <span className="muted small">
          {w.pos
            .split('・')
            .map((s) => names[s] || s)
            .join(' / ')}{' '}
          ·{' '}
          {w.pos.includes('助词') && ['は', 'へ', 'を'].includes(w.term)
            ? ({ は: 'wa', へ: 'e', を: 'o' } as Record<string, string>)[w.term]
            : romaji(w.reading)}
        </span>
        <span>{w.zh}</span>
      </div>
      {details && w.example && (
        <div className="row example">
          <AudioButton icon text={w.example} label="朗读例句" />
          <Japanese text={w.example} day={w.day} interactive={false} />
        </div>
      )}
      {w.ref && !w.edited && (
        <a
          href={'https://zh.wiktionary.org/wiki/' + encodeURIComponent(w.term) + '#日語'}
          target="_blank"
          rel="noreferrer"
          className="small"
        >
          维基词典贡献者 · CC BY-SA 4.0
        </a>
      )}
    </article>
  )
}
