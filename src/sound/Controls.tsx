import { useEffect } from 'react'
import { useApp } from '../lib/app'
import { catalog } from '../lib/resources'
import { Downloads } from '../ui/Downloads'
import { VolumeX, Volume2 } from 'lucide-react'
import { enableSound, level, mute, pageHidden, sceneChanged, useSound, vibration } from './mix'
import { allowed } from './score'
import './sound.css'

export function SoundScene({ page, day }: { page: string; day: number }) {
  const { assessment } = useApp()
  useEffect(() => {
    sceneChanged({ page, day, blocked: !!assessment })
  }, [page, day, !!assessment])
  useEffect(() => {
    const hide = () => pageHidden(true),
      watch = () => pageHidden(document.hidden)
    const stop = () => {
      hide()
      mute()
    }
    document.addEventListener('visibilitychange', watch)
    window.addEventListener('pagehide', stop)
    window.addEventListener('pageshow', watch)
    window.addEventListener('online', watch)
    watch()
    return () => {
      document.removeEventListener('visibilitychange', watch)
      window.removeEventListener('pagehide', stop)
      window.removeEventListener('pageshow', watch)
      window.removeEventListener('online', watch)
    }
  }, [])
  return null
}
export function SoundToggle() {
  const s = useSound()
  if (s.mode === 'off' && !s.foley) return null
  return (
    <button className="icon quick-mute" type="button" aria-label="关闭旅途声音" onClick={mute}>
      {s.playing ? <Volume2 /> : <VolumeX />}
    </button>
  )
}
export function SoundSettings() {
  const s = useSound()
  const { p, assessment } = useApp()
  const [page] = location.hash.slice(1).split('/')
  const here = allowed({ page: page || 'journal', day: p.day, blocked: !!assessment })
  return (
    <details className="travel-sounds">
      <summary>
        旅途声音{' '}
        <small>
          {s.playing === 'postcard'
            ? '手帐配乐'
            : s.playing === 'hakata'
              ? '博多站台'
              : s.playing === 'unzen'
                ? '云仙泉水'
                : s.mode === 'off' && !s.foley
                  ? '关'
                  : '已开启'}
        </small>
      </summary>
      <div role="group" aria-label="旅途背景音">
        {(
          [
            ['off', '关闭'],
            ['place', '沿途环境'],
            ['score', '手帐配乐'],
          ] as const
        ).map(([id, name]) => (
          <button
            key={id}
            type="button"
            aria-pressed={s.mode === id}
            onClick={() => void enableSound({ mode: id })}
          >
            {name}
          </button>
        ))}
      </div>
      <p>
        {s.mode === 'place'
          ? '博多听站台，云仙听泉水。其他地区暂时保持安静。'
          : '背景音只在手帐、地图和故事里响起。'}
        {!here ? '返回旅程后生效。' : ''}
      </p>
      <label>
        <input
          type="checkbox"
          checked={s.foley}
          onChange={(e) => void enableSound({ foley: e.target.checked })}
        />{' '}
        翻页、盖章和答题音效
      </label>
      {'vibrate' in navigator && (
        <label>
          <input type="checkbox" checked={s.touch} onChange={(e) => vibration(e.target.checked)} />{' '}
          答题时轻振
        </label>
      )}
      <label>
        旅途音量{' '}
        <input
          type="range"
          aria-label="旅途音量"
          min={0}
          max={100}
          value={Math.round(s.level * 100)}
          onChange={(e) => level(Number(e.target.value) / 100)}
        />
        <small>{Math.round(s.level * 100)}%</small>
      </label>
      <p>听日语、录音、做题时背景音会停下。只对本次打开生效，重新打开默认安静。</p>
      {s.error && <p role="status">{s.error}</p>}
      <Downloads
        day={p.day}
        compact
        extra={{ file: catalog.sound.download, action: '保存旅途声音', done: '旅途声音已存好' }}
      />
    </details>
  )
}
