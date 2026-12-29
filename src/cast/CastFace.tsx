import { useEffect, useState } from 'react'
import { Picture } from '../ui/Loading'
import { cached, catalog } from '../lib/resources'
import './cast.css'

export const cast = { rin: '林', tanaka: '田中老师', chiyo: '千代', haru: '小晴' }
export type Actor = keyof typeof cast
const expressions = { normal: 0, listen: 1, happy: 2, worry: 3, relief: 4 }
export type Mood = keyof typeof expressions

export function CastFace({
  actor,
  mood = 'normal',
  size = 88,
}: {
  actor: Actor
  mood?: Mood
  size?: number
}) {
  const key = 'cast-' + actor
  const path = catalog.art[key]
  const [ready, setReady] = useState(navigator.onLine ? path : null)
  useEffect(() => {
    if (!path || ready === path) return
    let active = true
    const online = () => {
      if (active) setReady(path)
    }
    window.addEventListener('online', online)
    if (navigator.onLine) online()
    else
      void cached(path)
        .then((r) => {
          if (r) online()
        })
        .catch(() => {})
    return () => {
      active = false
      window.removeEventListener('online', online)
    }
  }, [path, ready])
  return (
    <span
      className="cast-face"
      data-actor={actor}
      data-mood={mood}
      aria-hidden="true"
      style={{ width: size, height: size }}
    >
      {path && path === ready ? (
        <Picture
          image={key}
          alt=""
          style={{ transform: 'translateX(-' + expressions[mood] * 20 + '%)' }}
        />
      ) : (
        <b>{cast[actor].slice(0, 2)}</b>
      )}
    </span>
  )
}
