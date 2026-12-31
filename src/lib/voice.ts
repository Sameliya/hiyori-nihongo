import { useSyncExternalStore } from 'react'
import { resource, catalog } from './resources'
import { strFromU8, unzlibSync } from 'fflate'
import { voiceActivity } from '../sound/mix'
import { bucket } from './shards'
import { takeKey } from './speechKeys'
import { speechAvailable, speechClip, type SpeechSpeed, type SpeechVoice } from '../services/api'
type VoiceTable = Record<string, [string, number, number]>
const shards = new Map<number, Promise<VoiceTable>>()
const audioCache = new Map<string, Promise<Blob>>()
async function locate(text: string) {
  const index = bucket(text)
  if (!shards.has(index)) {
    const request = resource(catalog.voice.paths[index])
      .then((r) => r.arrayBuffer())
      .then((data) => {
        const raw = unzlibSync(new Uint8Array(data), { out: new Uint8Array(65536) })
        return JSON.parse(strFromU8(raw)) as VoiceTable
      })
      .catch((e) => {
        shards.delete(index)
        throw e
      })
    shards.set(index, request)
  }
  const group = await shards.get(index)!
  return Object.hasOwn(group, text) ? group[text] : undefined
}
export async function referenceAudio(text: string): Promise<Blob | null> {
  try {
    const entry = await locate(text)
    if (!entry) return null
    const [hash, offset, size] = entry
    if (!audioCache.has(hash)) {
      const promise = resource('voice/a-' + hash + '.pack')
        .then((res) => res.blob())
        .catch((err) => {
          audioCache.delete(hash)
          throw err
        })
      if (audioCache.size >= 5) audioCache.delete(audioCache.keys().next().value!)
      audioCache.set(hash, promise)
    }
    const chunk = await audioCache.get(hash)!
    if (chunk.size < offset + size) throw Error('片段缺失')
    return chunk.slice(offset, offset + size, 'audio/mpeg')
  } catch {
    return null
  }
}
export type HeardSample = { blob: Blob; rate: number; synthesized: boolean; fallback?: boolean }
const samples = new Map<string, Blob>()
const maxSampleBytes = 12 * 1024 * 1024
const longPassage = 120
let pending: { key: string; controller: AbortController; clip: Promise<Blob | null> } | undefined
let playbackScope: AbortController | undefined

// The player is monophonic. Two taps requesting the same rendering share
// one request; a different selection or an explicit stop aborts the first.
function lessonSample(text: string, key: string, speed: SpeechSpeed, voice?: SpeechVoice) {
  const cached = samples.get(key)
  if (cached) return cached
  if (pending?.key === key) return pending.clip
  const controller = new AbortController()
  const { signal } = controller
  const timeout = setTimeout(() => controller.abort(), text.length > longPassage ? 15000 : 8000)
  const clip = (async () => {
    try {
      // Hash the exact key, including any reading or punctuation. A word
      // key can distinguish two pronunciations of the same written form.
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
      if (signal.aborted) return null
      const id = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
      const blob = await speechClip(id, speed, voice, signal)
      if (!blob || signal.aborted) return null
      if (blob.size <= maxSampleBytes) {
        let size = Array.from(samples.values()).reduce((n, sample) => n + sample.size, blob.size)
        for (const [oldest, sample] of samples) {
          if (samples.size < 8 && size <= maxSampleBytes) break
          size -= sample.size
          samples.delete(oldest)
        }
        samples.set(key, blob)
      }
      return blob
    } catch {
      return null
    } finally {
      clearTimeout(timeout)
      if (pending?.controller === controller) pending = undefined
    }
  })()
  pending = { key, controller, clip }
  return clip
}
type Options = {
  started?: () => void
  speed?: number
  loop?: boolean
  end?: () => void
  playedThrough?: (complete: boolean) => void
  failed?: (s: string) => void
  speech?: { voice?: SpeechVoice; heard?: (sample: HeardSample) => void; localOnly?: boolean }
}
const subs = new Set<() => void>()
const subscribe = (cb: () => void) => {
  subs.add(cb)
  return () => {
    subs.delete(cb)
  }
}
const snapshot = () => playing
let playing = '',
  serial = 0,
  player: HTMLAudioElement | null = null,
  url = ''
function setPlaying(value: string) {
  playing = value
  if (typeof window !== 'undefined' && typeof window.clearTimeout === 'function') voiceActivity(!!value)
  subs.forEach((cb) => cb())
}
export function useAudio() {
  return useSyncExternalStore(subscribe, snapshot)
}
function releasePlayer() {
  if (player) {
    player.onended = player.onerror = null
    player.pause()
    // Cancel pending range reads before revoking the short-lived blob URL.
    player.removeAttribute('src')
    player.load()
    player = null
  }
  if (url) {
    URL.revokeObjectURL(url)
    url = ''
  }
}
function reset(reuse?: string) {
  serial++
  playbackScope?.abort()
  playbackScope = undefined
  if (pending && pending.key !== reuse) {
    pending.controller.abort()
    pending = undefined
  }
  releasePlayer()
  setPlaying('')
}
export function stop() {
  reset()
}
// A natural end alone is not evidence of a complete listen. A single
// contiguous range must cover the clip except for a small edge tolerance.
export function wholeClip(duration: number, played: Pick<TimeRanges, 'length' | 'start' | 'end'>) {
  if (!Number.isFinite(duration) || duration <= 0) return false
  const tolerance = Math.min(0.2, duration * 0.04)
  for (let i = 0; i < played.length; i++) {
    const from = played.start(i),
      to = played.end(i)
    if (
      Number.isFinite(from) &&
      from >= 0 &&
      Number.isFinite(to) &&
      to >= from &&
      from + Math.max(0, duration - to) <= tolerance
    )
      return true
  }
  return false
}
export async function play(text: string, options: Options = {}) {
  const { speed = 1, loop = false, end, failed, speech } = options
  const rate = speed === 0.8 ? 0.8 : 1
  const takes = speech && !options.playedThrough
  const key =
    takes && !speech.localOnly && speechAvailable()
      ? JSON.stringify([text, rate, speech.voice])
      : undefined
  reset(key)
  if (takes) {
    // Leaving a page while the service is working cancels this user action.
    // Returning to the app must never start a delayed clip.
    if (document.hidden) return stop()
    playbackScope = new AbortController()
    const { signal } = playbackScope
    window.addEventListener('pagehide', stop, { signal })
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) stop()
      },
      { signal },
    )
  }
  const id = serial
  const onend = () => {
    if (id !== serial) return
    const complete = !!(options.playedThrough && player && wholeClip(player.duration, player.played))
    stop()
    options.playedThrough?.(complete)
    end?.()
  }
  const onerror = (msg: string) => {
    if (id !== serial) return
    stop()
    if (failed) failed(msg)
    else window.dispatchEvent(new CustomEvent('hiyori-message', { detail: msg }))
  }
  setPlaying(text)
  // Try each recording at most once. The published MP3 is a compressed
  // copy of the same D4C take, also available offline. Only the service
  // fallback crosses the LAN or needs an ID. Exams always take one path.
  type Source = { name?: string; nativeRate: number; fallback?: boolean }
  const choices: Source[] = []
  function saved(name: string, nativeRate: number, fallback = false) {
    if (!choices.some((c) => c.name === name)) choices.push({ name, nativeRate, fallback })
  }
  if (takes && catalog.voice.takes) saved(takeKey(text, rate, speech.voice), rate)
  if (key) choices.push({ nativeRate: rate })
  if (takes && catalog.voice.takes && speech.voice) saved(takeKey(text, rate), rate, true)
  saved(text, 1, !!(takes && (speech.voice || rate !== 1)))

  async function next(reason?: string): Promise<void> {
    if (id !== serial) return
    const selected = choices.shift()
    if (!selected) return onerror(reason ?? missingClipMessage(text))
    const clip =
      selected.name !== undefined
        ? await referenceAudio(selected.name)
        : await lessonSample(text, key!, rate, speech?.voice)
    if (id !== serial) return
    if (!clip) return next(reason)
    return start(clip, selected.name === undefined, selected.nativeRate, selected.fallback)
  }
  async function start(
    clip: Blob,
    synthesized: boolean,
    nativeRate = 1,
    fallback = false,
  ): Promise<void> {
    if (id !== serial) return
    if (takes && document.hidden) return stop()
    let audio: HTMLAudioElement | undefined
    let started = false
    // A valid header can still belong to undecodable media. Only retry
    // before playback starts, never repeat part of an audible sentence.
    async function fail(message: string): Promise<void> {
      if (id !== serial || (audio && audio !== player)) return
      if (!started && synthesized && key) samples.delete(key)
      if (!started && choices.length) {
        releasePlayer()
        return next(message)
      }
      onerror(message)
    }
    try {
      url = URL.createObjectURL(clip)
      audio = new Audio(url)
      player = audio
      audio.loop = loop
      const playbackRate = speed / nativeRate
      audio.playbackRate = playbackRate
      if (choices.length || synthesized || options.started || speech?.heard)
        audio.addEventListener(
          'playing',
          () => {
            if (id !== serial || player !== audio) return
            started = true
            speech?.heard?.({ blob: clip, rate: playbackRate, synthesized, fallback })
            options.started?.()
          },
          { once: true },
        )
      audio.onended = onend
      audio.onerror = () => void fail('音频无法解码，请检查浏览器的媒体支持。')
      await audio.play()
    } catch (error) {
      const message = '没有开始播放。请检查浏览器的音频权限，点范读重试。'
      if ((error as Error)?.name === 'NotAllowedError') {
        if (!audio || player === audio) onerror(message)
      } else await fail(message)
    }
  }
  return next()
}
function missingClipMessage(text: string) {
  if (text.startsWith('departure:') || text.startsWith('duty:')) {
    return '这条留言尚未保存。可先看原文，或联网后再听。'
  }
  if (/^N1[BC]-\d+:/.test(text)) {
    return '听力音频暂不可用。请联网重试，或在这套卷的说明页下载整卷。'
  }
  if (text.startsWith('trial:')) {
    return '短卷录音还没存好。请联网重试，或先在听力开始前保存本卷。'
  }
  if (text.startsWith('weekly:')) {
    return '周测录音尚未保存。联网后可在试卷说明页下载。'
  }
  // A missing course clip must never be read by a different voice or be
  // mistaken for a completed first listen. Free text stays on this device.
  return '还没有这句的范读。课内原句可联网后再试，或先保存本地区课件。'
}
