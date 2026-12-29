// The profile stores preferences, not permission to use the mixer. These
// runtime channels always start off, even with a previously saved choice.
import { useSyncExternalStore } from 'react'
import { catalog, resource } from '../lib/resources'
import { quietStart, type SoundPreferences } from './schema'
import { nativeImpact } from '../native/haptics'
import {
  allowed,
  bedFor,
  effects,
  initialScene,
  type Bed,
  type Effect,
  type Rule,
  type SoundMode,
  type Track,
} from './score'

type Options = {
  mode: SoundMode
  foley: boolean
  touch: boolean
  level: number
  error: string
  playing: Bed | null
}
const initial: Options = {
  mode: 'off',
  foley: false,
  touch: false,
  level: quietStart.level,
  error: '',
  playing: null,
}
let state = initial
let scene = initialScene
let studio: AudioContext | undefined
let current: { source: AudioBufferSourceNode; gain: GainNode; name: Bed; start: number } | null = null
const offsets = new Map<Bed, number>()
let voice = false
let hidden = false
let returning = 0,
  revision = 0,
  cue = 0
let effect: AudioBufferSourceNode | undefined
let opening = 0
const buffers = new Map<Track, Promise<AudioBuffer>>()
const subscribers = new Set<() => void>()
function set(patch: Partial<Options>) {
  state = { ...state, ...patch }
  subscribers.forEach((notify) => notify())
}
export function useSound() {
  return useSyncExternalStore(subscribe, () => state)
}
function subscribe(fn: () => void) {
  subscribers.add(fn)
  return () => {
    subscribers.delete(fn)
  }
}
function load(key: Track, context: AudioContext) {
  const cached = buffers.get(key)
  if (cached) return cached
  const request = resource(catalog.sound.files[key])
    .then((r) => r.arrayBuffer())
    .then((raw) => context.decodeAudioData(raw))
    .catch((error) => {
      if (buffers.get(key) === request) buffers.delete(key)
      throw error
    })
  buffers.set(key, request)
  return request
}
function cut(immediate: boolean) {
  const fading = current
  current = null
  if (!fading) return
  const { gain, source } = fading
  const t = gain.context.currentTime
  if (source.buffer?.duration) {
    offsets.set(fading.name, Math.max(0, t - fading.start) % source.buffer.duration)
  }
  gain.gain.cancelScheduledValues(t)
  gain.gain.setValueAtTime(gain.gain.value, t)
  const end = immediate ? 0.018 : 0.28
  gain.gain.linearRampToValueAtTime(0, t + end)
  source.stop(t + end + 0.01)
  set({ playing: null })
}
function endEffect() {
  cue++
  effect?.stop()
  effect = undefined
}
function blocked() {
  return voice || hidden || !allowed(scene)
}
const strength = (name: Bed) => state.level * (name === 'postcard' ? 0.61 : 0.52)
async function update() {
  const next = blocked() || !state.level ? null : bedFor(state.mode, scene)
  const context = studio
  const epoch = ++revision
  if (blocked() || !state.level) endEffect()
  if (next && current?.name === next && context) {
    current.gain.gain.cancelScheduledValues(context.currentTime)
    current.gain.gain.setTargetAtTime(strength(next), context.currentTime, 0.06)
    return
  }
  cut(!next || blocked())
  if (!next || !context || context.state !== 'running') return
  try {
    const data = await load(next, context)
    if (epoch !== revision || context !== studio || blocked() || context.state !== 'running') return
    const source = context.createBufferSource(),
      gain = context.createGain()
    source.buffer = data
    source.loop = true
    source.connect(gain).connect(context.destination)
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
    }
    gain.gain.value = 0
    gain.gain.linearRampToValueAtTime(strength(next), context.currentTime + 0.45)
    const offset = (offsets.get(next) ?? 0) % data.duration
    source.start(0, offset)
    current = { source, gain, name: next, start: context.currentTime - offset }
    set({ playing: next, error: '' })
  } catch {
    if (epoch === revision) set({ error: '这段背景音还没存到本机。联网后可再试。' })
  }
}
export type Gesture = Pick<Event, 'isTrusted'>
export function inForeground(gesture: Gesture) {
  return gesture.isTrusted && !hidden && !document.hidden
}

// Opening a saved profile, changing a route or adjusting the level does
// not create a context. Only a foreground press on an audio control can.
export async function enableSound(patch: Partial<Pick<Options, 'mode' | 'foley'>>, gesture: Gesture) {
  if (!inForeground(gesture)) return false
  const attempt = ++opening
  const mode = patch.mode ?? state.mode
  const foley = patch.foley ?? state.foley
  if (!foley && mode === 'off') {
    mute()
    return true
  }
  let candidate: AudioContext | undefined
  try {
    if (!studio || studio.state === 'closed') studio = new AudioContext()
    candidate = studio
    if (candidate.state !== 'running') await candidate.resume()
    if (studio !== candidate || attempt !== opening) return false
    if (hidden || document.hidden || candidate.state !== 'running') {
      mute()
      return false
    }
    set({ mode, foley, error: '' })
    if (!foley) endEffect()
    else if (state.level && !blocked())
      for (const name of effects) void load(name, candidate).catch(() => {})
    void update()
    return true
  } catch {
    if (attempt === opening && studio === candidate) {
      mute()
      set({ error: '这台设备暂时无法开启旅途音效。' })
    }
    return false
  }
}
export function level(value: number) {
  if (!Number.isFinite(value)) return
  set({ level: Math.min(1, Math.max(0, value)) })
  void update()
}
export function vibration(touch: boolean, gesture: Gesture) {
  if (!touch || inForeground(gesture)) set({ touch })
}
export function mute() {
  opening++
  revision++
  cut(true)
  endEffect()
  const prior = studio
  studio = undefined
  buffers.clear()
  offsets.clear()
  if (prior && prior.state !== 'closed') void prior.close().catch(() => {})
  set({ mode: 'off', foley: false, playing: null, error: '' })
}
// Always revoke the current page's grants when replacing a profile. This
// also invalidates in-flight starts and decodes from the previous session.
export function resetSound(saved: SoundPreferences = quietStart) {
  mute()
  set({ level: saved.level, touch: false })
}

// A different tab may mute us, but its sound choices cannot start or
// unmute anything here. Local controls have already applied their changes.
export function syncSound(saved: SoundPreferences = quietStart) {
  if (
    state.level !== saved.level ||
    (state.mode !== 'off' && saved.mode !== state.mode) ||
    (state.foley && !saved.foley) ||
    (state.touch && !saved.touch)
  )
    resetSound(saved)
}
export function sceneChanged(next: Rule) {
  const turn = scene.page === 'journal' && next.page === 'journal' && scene.day !== next.day
  scene = next
  endEffect()
  void update()
  if (turn) feedback('paper')
}
export function pageHidden(value: boolean) {
  hidden = value
  if (hidden) {
    revision++
    cut(true)
    endEffect()
    if (studio?.state === 'running') void studio.suspend().catch(() => {})
  } else if (studio) {
    const context = studio
    void context
      .resume()
      .then(() => {
        if (studio === context) void update()
      })
      .catch(() => {})
  }
}
export function voiceActivity(value: boolean) {
  window.clearTimeout(returning)
  if (value) {
    voice = true
    void update()
  } else if (voice) {
    // The gaps between turns in a dialogue must stay completely quiet.
    returning = window.setTimeout(() => {
      voice = false
      void update()
    }, 800)
  }
}
export function feedback(name: Effect) {
  if (blocked()) return
  if (state.touch && name !== 'paper') {
    try {
      if (!nativeImpact(name))
        navigator.vibrate?.(name === 'erase' ? [12, 32, 12] : name === 'stamp' ? 23 : 10)
    } catch {
      /* Vibration support is optional, even when the property exists. */
    }
  }
  const context = studio
  if (!context || !state.level || context.state !== 'running' || !state.foley) return
  const epoch = ++cue
  const started = performance.now()
  void load(name, context)
    .then((data) => {
      if (
        epoch !== cue ||
        blocked() ||
        !state.foley ||
        studio !== context ||
        performance.now() - started > 180
      )
        return
      effect?.stop()
      const source = context.createBufferSource()
      const gain = context.createGain()
      gain.gain.value = state.level * 1.15
      source.buffer = data
      source.connect(gain).connect(context.destination)
      source.onended = () => {
        source.disconnect()
        gain.disconnect()
        if (effect === source) effect = undefined
      }
      effect = source
      source.start()
    })
    .catch(() => {})
}
