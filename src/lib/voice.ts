import { useSyncExternalStore } from 'react'
import { resource, catalog, json } from './resources'
import { bucket } from './shards'
type VoiceTable = Record<string, [string, number, number]>
const shards = new Map<number, Promise<VoiceTable>>()
const audioCache = new Map<string, Promise<Blob>>()
async function locate(text: string) {
  const index = bucket(text)
  if (!shards.has(index)) {
    const request = json<VoiceTable>(catalog.voice.paths[index]).catch((e) => {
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
type Options = { speed?: number; loop?: boolean; end?: () => void; failed?: (s: string) => void }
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
let activeUtterance: SpeechSynthesisUtterance | null = null
function setPlaying(value: string) {
  playing = value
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
    player = null
  }
  if (url) {
    URL.revokeObjectURL(url)
    url = ''
  }
  if (activeUtterance) {
    activeUtterance.onend = activeUtterance.onerror = null
    window.speechSynthesis?.cancel()
    activeUtterance = null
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
      audio.onended = onend
      audio.onerror = () => onerror('音频无法解码，请检查浏览器的媒体支持。')
      await audio.play()
      return
    } catch {
      if (id !== serial) return
    }
  }
  try {
    if (!window.speechSynthesis) {
      onerror('本机没有日语语音，请选用课内范读。')
      return
    }
    const synth = window.speechSynthesis
    const voice = synth
      .getVoices()
      .filter((v) => /^ja/i.test(v.lang))
      .sort((a, b) => Number(b.localService) - Number(a.localService))[0]
    if (!voice || (!navigator.onLine && !voice.localService)) {
      onerror('暂时听不到范读。联网后可先缓存本地区音频，或安装系统日语语音。')
      return
    }
    activeUtterance = new SpeechSynthesisUtterance(text.includes('・') ? text.split('・').at(-1) : text)
    activeUtterance.voice = voice
    activeUtterance.rate = speed
    activeUtterance.lang = 'ja-JP'
    activeUtterance.onend = () => {
      if (id === serial && loop) void play(text, options)
      else onend()
    }
    activeUtterance.onerror = () => onerror('系统日语语音暂时不可用，请使用课内范读。')
    synth.speak(activeUtterance)
  } catch {
    onerror('未能开始朗读，请检查浏览器的声音权限。')
  }
}
