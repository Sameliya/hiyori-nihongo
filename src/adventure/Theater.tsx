import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Bookmark, Highlighter, ArrowUpRight } from 'lucide-react'
import { useApp } from '../lib/app'
import { frontRequest } from './scenes'
import type { Session } from './session'
import './theater.css'

const pages = ['甲', '乙', '划线'] as const
type Page = (typeof pages)[number]
const key = 'theater:91:marks:v1'

// Scroll offsets belong to this tab and screen. Don't rewrite the learning profile on every swipe.
function Passage({ page, run, children }: { page: Page; run: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const { p } = useApp()
  useLayoutEffect(() => {
    const el = ref.current!
    const name = 'hiyori:theater:' + new URL('./', document.baseURI).href + ':' + page
    const prefix = p.created + ':' + run + ':'
    try {
      const saved = sessionStorage.getItem(name)
      if (saved?.startsWith(prefix)) el.scrollTop = Number(saved.slice(prefix.length)) || 0
    } catch {
      // The text remains readable when private browsing blocks storage.
    }
    function remember() {
      try {
        sessionStorage.setItem(name, prefix + el.scrollTop)
      } catch {
        // Reading position is optional.
      }
    }
    window.addEventListener('pagehide', remember)
    return () => {
      remember()
      window.removeEventListener('pagehide', remember)
    }
  }, [page, p.created, run])
  return (
    <div
      ref={ref}
      className="passage"
      role="region"
      aria-label={page === '划线' ? '我的划线' : '剧评' + page + '原文'}
      tabIndex={0}
    >
      {children}
    </div>
  )
}

export function Theater({
  source,
  session,
  children,
}: {
  source: string
  session: Session
  children: (marks: ReadonlySet<string>) => ReactNode
}) {
  const { p, draft, locked } = useApp()
  const step = session.history.length
  // Before the first answer the seed can change on reload. A replay starts a clean reading.
  const run = session.firstRun ? String(session.seed) : 'first'
  const [savedRun, lastPage, ...lines] = (p.drafts[key] || '').split('\n')
  const [intro, a, b] = source.split(/(?<=。)[甲乙]。/u)
  const reviews = [a, b].flatMap((text, i) =>
    (text?.match(/[^。]+。/gu) ?? []).map((line) => ({ author: pages[i], line })),
  )
  const marks = new Set(
    savedRun === run ? reviews.filter(({ line }) => lines.includes(line)).map(({ line }) => line) : [],
  )
  const initial = savedRun === run && lastPage === '乙' ? '乙' : '甲'
  const [page, select] = useState<Page>(initial)
  const [expanded, expand] = useState(step === 0)
  const reader = useRef<HTMLDetailsElement>(null)
  const jump = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    if (jump.current == null || !reader.current) return
    const target = Array.from(reader.current.querySelectorAll<HTMLButtonElement>('.theater-line')).find(
      (node) => node.textContent === jump.current,
    )
    if (target) {
      target.focus({ preventScroll: true })
      target.scrollIntoView({ block: 'center' })
    } else reader.current.scrollIntoView({ block: 'nearest' })
    jump.current = undefined
  }, [page])
  function turnTo(name: Page, line = '') {
    if (page === name) return
    jump.current = line
    select(name)
    if (!locked && name !== '划线') draft(key, [run, name, ...marks].join('\n'))
  }
  const marked = page === '划线'
  const visible = reviews.filter(({ author, line }) => (marked ? marks.has(line) : page === author))
  return (
    <>
      {step > 0 && (
        <blockquote lang="ja" className="order-slip">
          {frontRequest(session.seed)
            ? '男が胸のポケットで何をしたのか、今度は間近で確かめたいんです。'
            : '女が封筒を開けようとする場面で、ほかの客の反応も舞台と一緒に見たいんです。'}
        </blockquote>
      )}
      <details
        ref={reader}
        className="source-text theater"
        open={expanded}
        onToggle={(e) => expand(e.currentTarget.open)}
      >
        <summary>两篇剧评{marks.size > 0 && <small>已划 {marks.size} 句</small>}</summary>
        {expanded && (
          <>
            <div className="theater-tabs" role="group" aria-label="查看剧评">
              {pages.map((name) => (
                <button key={name} aria-pressed={page === name} onClick={() => turnTo(name)}>
                  {name === '划线' ? (
                    <>
                      <Highlighter size={15} />
                      划线
                    </>
                  ) : (
                    '剧评' + name
                  )}
                </button>
              ))}
            </div>
            <p className="theater-tip">
              {marked ? '点一句，回到原文看上下文。' : '点原句划线，再点取消。划线不计分。'}
            </p>
            <Passage key={page} page={page} run={run}>
              {page === '甲' && (
                <p lang="ja" className="theater-intro">
                  {intro}
                </p>
              )}
              {marked && !visible.length && <p>还没有划线。去甲或乙的剧评里，点一句想留作依据的话。</p>}
              {visible.map(({ line, author }) => (
                <button
                  className="theater-line"
                  key={line}
                  aria-pressed={marked ? undefined : marks.has(line)}
                  disabled={locked && !marked}
                  onClick={() => {
                    if (marked) return turnTo(author, line)
                    const next = new Set(marks)
                    if (next.has(line)) next.delete(line)
                    else next.add(line)
                    draft(key, [run, author, ...next].join('\n'))
                  }}
                >
                  {marked && (
                    <small>
                      剧评{author} <ArrowUpRight aria-hidden />
                    </small>
                  )}
                  {!marked && marks.has(line) && <Bookmark aria-hidden fill="currentColor" />}
                  <span lang="ja">{line}</span>
                </button>
              ))}
            </Passage>
          </>
        )}
      </details>
      {children(marks)}
    </>
  )
}
