import { useSyncExternalStore } from 'react'
import { resource, catalog } from './resources'
import { strFromU8, unzlibSync } from 'fflate'
import { voiceActivity } from '../sound/mix'
import { bucket } from './shards'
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
type Options = {
  started?: () => void
  speed?: number
  loop?: boolean
  end?: () => void
  failed?: (s: string) => void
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
export function stop() {
  serial++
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
  setPlaying('')
}
export async function play(text: string, options: Options = {}) {
  stop()
  const id = serial,
    { speed = 1, loop = false, end, failed } = options
  const onend = () => {
    if (id !== serial) return
    stop()
    end?.()
  }
  const onerror = (msg: string) => {
    if (id !== serial) return
    stop()
    if (failed) failed(msg)
    else window.dispatchEvent(new CustomEvent('hiyori-message', { detail: msg }))
  }
  setPlaying(text)
  const clip = await referenceAudio(text)
  if (id !== serial) return
  if (clip) {
    try {
      url = URL.createObjectURL(clip)
      const audio = new Audio(url)
      player = audio
      audio.loop = loop
      audio.playbackRate = speed
      if (options.started)
        audio.addEventListener(
          'playing',
          () => {
            if (id === serial) options.started?.()
          },
          { once: true },
        )
      audio.onended = onend
      audio.onerror = () => onerror('音频无法解码，请检查浏览器的媒体支持。')
      await audio.play()
      return
    } catch {
      if (id !== serial) return
    }
  }
  if (text.startsWith('departure:') || text.startsWith('duty:')) {
    onerror('这条留言尚未保存。可先看原文，或联网后再听。')
    return
  }
  if (/^N1[BC]-\d+:/.test(text)) {
    onerror('听力音频暂不可用。请联网重试，或在这套卷的说明页下载整卷。')
    return
  }
  if (text.startsWith('trial:')) {
    onerror('短卷录音还没存好。请联网重试，或先在听力开始前保存本卷。')
    return
  }
  if (text.startsWith('weekly:')) {
    onerror('周测录音尚未保存。联网后可在试卷说明页下载。')
    return
  }
  // A missing course clip must never be read by a different voice or be
  // mistaken for a completed first listen. Free text stays on this device.
  onerror(
    clip
      ? '没有开始播放。请检查浏览器的音频权限，点范读重试。'
      : '还没有这句的范读。课内原句可联网后再试，或先保存本地区课件。',
  )
}
