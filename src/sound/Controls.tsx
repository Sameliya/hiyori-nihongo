import { useEffect, useLayoutEffect, useRef } from 'react'
import { VolumeX, Volume2 } from 'lucide-react'
import { useApp } from '../lib/app'
import { hasNativeHaptics } from '../native/haptics'
import { catalog } from '../lib/resources'
import { Downloads } from '../ui/Downloads'
import {
  enableSound,
  inForeground,
  level,
  mute,
  pageHidden,
  resetSound,
  sceneChanged,
  syncSound,
  useSound,
  vibration,
  type Gesture,
} from './mix'
import { quietStart, type SoundPreferences } from './schema'
import { allowed } from './score'
import './sound.css'

export function SoundScene({ page, day }: { page: string; day: number }) {
  const { p, assessment } = useApp()
  const saved = useRef(p.sound)
  useLayoutEffect(() => {
    saved.current = p.sound
    syncSound(p.sound)
  }, [p.sound])
  useEffect(() => {
    sceneChanged({ page, day, blocked: !!assessment })
  }, [page, day, !!assessment])
  useEffect(() => {
    const watch = () => pageHidden(document.hidden)
    const stop = () => {
      pageHidden(true)
      resetSound(saved.current)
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

// Save only field changes from a sound control. Scene changes, voice ducking
// and page teardown do not write to the profile or implicitly grant access.
function useControls() {
  const { p, commit } = useApp()
  const s = useSound()
  const saved = p.sound ?? quietStart
  const active = s.mode !== 'off' || s.foley
  const pending = (saved.mode !== 'off' && s.mode !== saved.mode) || (saved.foley && !s.foley)
  function remember(patch: Partial<SoundPreferences>) {
    const ok = commit((profile) => {
      if (profile.sound) Object.assign(profile.sound, patch)
      else profile.sound = { ...quietStart, ...patch }
    })
    if (!ok) resetSound(saved)
  }
  async function choose(gesture: Gesture, patch: Partial<Pick<SoundPreferences, 'mode' | 'foley'>>) {
    if (await enableSound(patch, gesture)) remember({ ...patch, chosen: true })
  }
  function silence() {
    mute()
    remember({ mode: 'off', foley: false, chosen: true })
  }
  function resume(gesture: Gesture) {
    void enableSound({ mode: saved.mode, foley: saved.foley }, gesture)
  }
  function adjust(gesture: Gesture, value: number) {
    if (!inForeground(gesture) || !Number.isFinite(value)) return
    const gain = Math.min(1, Math.max(0, value))
    level(gain)
    remember({ level: gain })
  }
  function touch(gesture: Gesture, value: boolean) {
    if (!inForeground(gesture)) return
    vibration(value, gesture)
    remember({ touch: value })
  }
  return { s, saved, active, pending, choose, silence, resume, adjust, touch }
}

export function FirstSoundChoice() {
  const { s, saved, choose, silence } = useControls()
  if (saved.chosen) return null
  return (
    <section className="first-sound-choice" aria-label="旅途声音">
      <p>背景音可选，日语对白可单独播放。</p>
      <div role="group" aria-label="选择旅途声音">
        <button type="button" onClick={silence}>
          保持安静
        </button>
        <button type="button" onClick={(e) => void choose(e, { mode: 'place' })}>
          沿途环境音
        </button>
        <button type="button" onClick={(e) => void choose(e, { mode: 'score' })}>
          手帐配乐
        </button>
      </div>
      {s.error && <p role="status">{s.error}</p>}
    </section>
  )
}

export function SoundToggle() {
  const { s, active, pending, silence, resume } = useControls()
  if (!active && !pending) return null
  const label = active ? '关闭旅途声音' : '恢复旅途声音'
  return (
    <button
      className="icon quick-mute"
      type="button"
      aria-label={label}
      title={label}
      onClick={active ? silence : resume}
    >
      {s.playing ? <Volume2 /> : <VolumeX />}
    </button>
  )
}

export function SoundSettings() {
  const { s, saved, pending, choose, resume, adjust, touch } = useControls()
  const { p, assessment } = useApp()
  const [page] = location.hash.slice(1).split('/')
  const here = allowed({ page: page || 'journal', day: p.day, blocked: !!assessment })
  return (
    <details className="travel-sounds">
      <summary>
        旅途声音{' '}
        <small>
          {pending
            ? '待开启'
            : s.playing === 'postcard'
              ? '手帐配乐'
              : s.playing === 'hakata'
                ? '博多站台'
                : s.playing === 'unzen'
                  ? '云仙泉水'
                  : saved.mode === 'off' && !saved.foley
                    ? '已关闭'
                    : '已开启'}
        </small>
      </summary>
      <div role="group" aria-label="旅途背景音">
        {(
          [
            ['off', '关闭'],
            ['place', '沿途环境音'],
            ['score', '手帐配乐'],
          ] as const
        ).map(([id, name]) => (
          <button
            key={id}
            type="button"
            aria-pressed={saved.mode === id}
            onClick={(e) => void choose(e, { mode: id })}
          >
            {name}
          </button>
        ))}
      </div>
      <p>
        {saved.mode === 'place'
          ? '博多有站台声，云仙有泉水声。其他地区暂无环境音。'
          : '背景音只在手帐、路线和故事中播放。'}
        {!here ? '返回旅程后生效。' : ''}
      </p>
      <label>
        <input
          type="checkbox"
          checked={saved.foley}
          onChange={(e) => void choose(e, { foley: e.target.checked })}
        />{' '}
        翻页、盖章和答题音效
      </label>
      {('vibrate' in navigator || hasNativeHaptics()) && (
        <>
          <label>
            <input type="checkbox" checked={saved.touch} onChange={(e) => touch(e, e.target.checked)} />{' '}
            答题时轻振
          </label>
          {saved.touch && !s.touch && (
            <button type="button" className="link" onClick={(e) => touch(e, true)}>
              恢复答题轻振
            </button>
          )}
        </>
      )}
      <label>
        旅途音量{' '}
        <input
          type="range"
          aria-label="旅途音量"
          min={0}
          max={100}
          value={Math.round(saved.level * 100)}
          onChange={(e) => adjust(e, Number(e.target.value) / 100)}
        />
        <small>{Math.round(saved.level * 100)}%</small>
      </label>
      <p>声音设置随进度保存。下次打开时，点声音按钮恢复播放。听日语、录音或做题时，背景音会暂停。</p>
      {pending && (
        <button type="button" className="btn secondary" onClick={resume}>
          恢复旅途声音
        </button>
      )}
      {s.error && <p role="status">{s.error}</p>}
      <Downloads
        day={p.day}
        compact
        extra={{ file: catalog.sound.download, action: '下载旅途声音', done: '旅途声音已下载' }}
      />
    </details>
  )
}
