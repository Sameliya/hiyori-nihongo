import { useEffect, useRef } from 'react'

// Browser scrollIntoView normally targets the visual viewport, which still
// includes both fixed bars. Move only as much as a newly enabled action needs.
export function bringActionIntoView(el: HTMLElement) {
  const nav = document.querySelector('.main-nav')
  const header = document.querySelector('.site-header')
  const top = (header?.getBoundingClientRect().bottom ?? 0) + 9
  const lower =
    (nav && getComputedStyle(nav).position === 'fixed' ? nav.getBoundingClientRect().top : innerHeight) -
    12
  const rect = el.getBoundingClientRect()
  if (rect.bottom <= lower || rect.bottom < top || lower <= top) return
  // A long question may be taller than the available area. Preserve its beginning.
  const adjustment = Math.min(rect.bottom - lower, rect.top - top)
  if (adjustment > 0) window.scrollBy({ top: Math.ceil(adjustment), behavior: 'instant' })
}

export function useActionView(signal: string | false) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!signal) return
    const frame = requestAnimationFrame(() => {
      if (ref.current) bringActionIntoView(ref.current)
    })
    return () => cancelAnimationFrame(frame)
  }, [signal])
  return ref
}
