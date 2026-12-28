import { use } from 'react'
import { bucket } from './shards'
import type { SoundWorkshop, ContrastWorkshop } from './workshops'
import {
  choiceCounts,
  lessons,
  putPaper,
  putWords,
  wordId,
  type Bank,
  type Course,
  type Grammar,
  type Question,
  type Word,
} from './course'
import { useDictionary, useRuby, type Segment } from './japanese'
type ResourcePair = [string, number]
export type Catalog = {
  directory: {
    day: number
    title: string
    goal: string
    wordCount: number
    grammar: Pick<Grammar, 'name'>
    path: string
  }[]
  tests: Record<string, { path: string; choices: number[]; banks: Bank[] }>
  dictionary: { core: string; primary: string; dict: string[]; contexts: string[]; readings: string[] }
  printable: { path: string; bytes: number }
  bundleSize: number
  workshops: { sound: string; meaning: string }
  handbook: string
  art: Record<string, string>
  voice: { paths: string[]; regions: { path: string; bytes: number }[]; timed: string }
  all: string
}
type ShortEntry = Parameters<typeof useDictionary>[0]
type LessonChunk = { lesson: Course; ruby: Record<string, Segment[]>; terms: Word[] }
type GrammarEntry = { day: number; title: string; grammar: Grammar }
export let catalog: Catalog
export let directory: Catalog['directory'] = []
const scope = () => new URL('./', document.baseURI).href
export const bucketName = (path: string) =>
  'hiyori-runtime:' +
  scope() +
  ':' +
  (path.startsWith('voice/') ? 'audio' : path.startsWith('art/') ? 'art' : 'data')
export async function cached(path: string) {
  if (!('caches' in window)) return undefined
  return (await caches.open(bucketName(path))).match(new URL(path, scope())).catch(() => undefined)
}
// The very first navigation can run before clients.claim(). Use the same
// scoped stores as the worker, so the first lesson can still reopen offline.
export async function resource(path: string, signal?: AbortSignal, forceSave = false) {
  if (!/^(?:(?:data|art|voice)\/[a-zA-Z0-9_-]+\.(?:webp|pack|mp3|json)|catalog\.json)$/.test(path))
    throw Error('资源地址无效')
  const url = new URL(path, scope())
  if (path === 'catalog.json') return fetch(url, { signal, cache: 'no-store' })
  const controlled = !!navigator.serviceWorker?.controller
  const manual = !controlled || forceSave || !navigator.onLine
  if (manual) {
    const prior = await cached(path).catch(() => undefined)
    if (prior) return prior
  }
  const res = await fetch(url, { signal })
  if (!res.ok || res.status !== 200) throw Error('无法读取课件')
  if (manual && 'caches' in window && (!controlled || forceSave)) {
    try {
      const cache = await caches.open(bucketName(path))
      if (!controlled || !(await cache.match(url))) await cache.put(url, res.clone())
    } catch (err) {
      if (forceSave) throw err
    }
  }
  return res
}
export async function json<T>(path: string): Promise<T> {
  return (await resource(path)).json()
}
export async function initCatalog() {
  const path = document
    .querySelector<HTMLMetaElement>('meta[name="hiyori-catalog"]')!
    .content.replace(/^\.\//, '')
  catalog = await json<Catalog>(path)
  directory = catalog.directory
  for (const [id, paper] of Object.entries(catalog.tests)) choiceCounts[id] = paper.choices
}
const loading = new Map<string, Promise<unknown>>()
const failed = new Set<string>()
export function retryFailed() {
  for (const key of failed) loading.delete(key)
  failed.clear()
}
function once<T>(id: string, fn: () => Promise<T>) {
  const prior = loading.get(id)
  if (prior) return prior as Promise<T>
  const pending = fn().catch((err) => {
    if (id.startsWith('dictionary')) loading.delete(id)
    else failed.add(id)
    throw err
  })
  loading.set(id, pending)
  return pending
}
const terms = new Map<string, Word>()
let dictionaryLevel = 0
let primary: ShortEntry = []
export function loadLesson(day: number) {
  return once('lesson:' + day, async () => {
    const chunk = await json<LessonChunk>(directory[day - 1].path)
    useRuby(chunk.ruby)
    lessons[day - 1] = chunk.lesson
    if (dictionaryLevel < 2) {
      for (const w of [...chunk.terms, ...chunk.lesson.words]) terms.set(wordId(w), w)
      if (!dictionaryLevel) putWords([...terms.values()].filter((w) => !w.supplement))
      useDictionary(
        primary,
        [...terms.values()].filter((w) => w.supplement),
      )
    }
    return chunk.lesson
  })
}
export function useLesson(day: number): Course {
  return use(loadLesson(day))
}
export function usePaper(id: string) {
  return use(
    once('exam:' + id, async () => {
      const questions = await json<Question[]>(catalog.tests[id].path)
      putPaper(id, questions)
      return questions
    }),
  )
}
export function useSoundWorkshop() {
  return use(once('workshop:sound', () => json<SoundWorkshop>(catalog.workshops.sound)))
}
export function useContrastWorkshop() {
  return use(
    once('workshop:meaning', async () => {
      const book = await json<ContrastWorkshop>(catalog.workshops.meaning)
      useRuby(book.ruby)
      return book
    }),
  )
}
export function useHandbook() {
  return use(once('grammar', () => json<GrammarEntry[]>(catalog.handbook)))
}
export function sampleReading(text: string) {
  const key = bucket(text)
  return once('dictionary:sample:' + key, async () => {
    const notes = await json<Record<string, Segment[]>>(catalog.dictionary.readings[key])
    useRuby(notes)
  })
}
export async function loadDictionary(full = true) {
  const d = catalog.dictionary
  await once('dictionary:primary', async () => {
    const [core, teaching] = await Promise.all([json<Word[]>(d.core), json<ShortEntry>(d.primary)])
    dictionaryLevel = 1
    primary = teaching
    putWords(core)
    useDictionary(
      primary,
      [...terms.values()].filter((w) => w.supplement),
    )
  })
  if (!full) return
  return once('dictionary:full', async () => {
    const [glosses, refs] = await Promise.all([
      Promise.all(d.contexts.map((k) => json<Word[]>(k))),
      Promise.all(d.dict.map((k) => json<ShortEntry>(k))),
    ])
    dictionaryLevel = 2
    useDictionary(primary.concat(refs.flat()), glosses.flat())
    terms.clear()
  })
}
export const downloadInfo = (zone: number) =>
  zone === -2
    ? catalog.printable
    : zone === -1
      ? { path: catalog.all, bytes: catalog.bundleSize }
      : catalog.voice.regions[zone]
export const manifest = async (zone: number, signal?: AbortSignal): Promise<ResourcePair[]> =>
  (await resource(downloadInfo(zone).path, signal)).json()
export async function saveResources(
  files: ResourcePair[],
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  let at = 0,
    done = 0
  async function next() {
    while (at < files.length) {
      signal.throwIfAborted()
      const [file, size] = files[at++]
      if (!(await cached(file))) {
        const res = await resource(file, signal, true)
        const bytes = await res.arrayBuffer()
        if (bytes.byteLength !== size) {
          await (await caches.open(bucketName(file))).delete(new URL(file, scope()))
          throw Error('文件不完整')
        }
      }
      done += size
      progress(done)
    }
  }
  await Promise.all(Array.from({ length: 4 }, next))
}
