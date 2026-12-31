import { use } from 'react'
import { initServices } from '../services/api'
import { hasBundledCourse } from '../native/runtime'
import { practiceWords } from '../advanced/practice'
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
  type PinNote,
  type Question,
  type Word,
} from './course'
import { useDictionary, useRuby, type Segment } from './japanese'
type ResourcePair = [string, number]
type DownloadFile = { path: string; bytes: number }
export type Catalog = {
  features: {
    id: number
    desk: import('../edition/types').Desk
    title: string
    path: string
    download: DownloadFile
  }[]
  regional: { day: number; path: string }[]
  edition: (import('../edition/lineup').Headline & {
    path: string
    recorded: boolean
    download: DownloadFile
  })[]
  sound: { files: Record<import('../sound/score').Track, string>; download: DownloadFile }
  cabinets: import('../typecase/types').CabinetLink[]
  typeface: string
  press: { day: number; path: string }[]
  trials: { id: string; name: string; path: string; download: DownloadFile }[]
  travelRuby: Record<string, Segment[]>
  directory: {
    day: number
    topic: string
    title: string
    goal: string
    wordCount: number
    stop?: { title: string; task: string }
    grammar: Pick<Grammar, 'name'>
    path: string
  }[]
  tests: Record<
    string,
    {
      path: string
      choices: number[]
      banks: Bank[]
      topics?: string[]
      coaching?: string
      previous?: string
      title?: string
      postscript?: PinNote
      download?: DownloadFile
    }
  >
  dictionary: { core: string; primary: string; dict: string[]; contexts: string[]; readings: string[] }
  printable: DownloadFile
  bundleSize: number
  workshops: { sound: string; meaning: string }
  handbook: string
  art: Record<string, string>
  voice: {
    takes?: boolean
    duties: (import('../duty/record').DutyLink & { download: DownloadFile })[]
    mailbags: { path: string; count: number; download: DownloadFile }[]
    paths: string[]
    regions: (DownloadFile & { journey: DownloadFile })[]
    timed: string
    editions: Record<string, { path: string; timeline: typeof import('../data/n1-timeline.json') }>
    full: DownloadFile[]
  }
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
  if (hasBundledCourse()) return resource(path)
  if (!('caches' in window)) return undefined
  return (await caches.open(bucketName(path))).match(new URL(path, scope())).catch(() => undefined)
}
// The very first navigation can run before clients.claim(). Use the same
// scoped stores as the worker, so the first lesson can still reopen offline.
export async function resource(path: string, signal?: AbortSignal, forceSave = false): Promise<Response> {
  if (!/^(?:(?:data|art|voice)\/[a-zA-Z0-9_-]+\.(?:webp|pack|mp3|json|woff2)|catalog\.json)$/.test(path))
    throw Error('资源地址无效')
  const url = new URL(path, scope())
  if (hasBundledCourse()) {
    const res = await fetch(url, { signal })
    if (!res.ok) throw Error('安装包中的课件缺失。')
    return res
  }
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
  const response = await resource(path)
  catalog = (await response.json()) as Catalog
  initServices(response.headers.get('X-Hiyori-Services'))
  directory = catalog.directory
  useRuby(catalog.travelRuby)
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
      useDictionary(primary, [...terms.values()].filter((w) => w.supplement).concat(practiceWords))
    }
    return chunk.lesson
  })
}
export function useLesson(day: number): Course {
  return use(loadLesson(day))
}
export function useCabinet(day: number) {
  const link = catalog.cabinets[day - 1]
  return use(
    once(link.path, async () => {
      const cabinet = await json<import('../typecase/types').Cabinet>(link.path)
      if (dictionaryLevel < 2) {
        for (const item of cabinet.trays.flatMap((t) => t.sorts))
          if (item.source === '补充') {
            const w = { ...item.word, supplement: true }
            terms.set(wordId(w), w)
          }
        useDictionary(primary, [...terms.values()].filter((w) => w.supplement).concat(practiceWords))
      }
      return cabinet
    }),
  )
}
export function useFeature(id: number) {
  const item = catalog.features.find((d) => d.id === id)
  if (!item) throw Error('这组对读稿件还没有收录。')
  return use(once(item.path, () => json<import('../../content/features/types').Feature>(item.path)))
}
export function useDispatch(id: string) {
  const row = catalog.edition.find((item) => item.id === id)
  if (!row) throw Error('找不到这篇稿件。')
  return use(once(row.path, () => json<import('../edition/types').Dispatch>(row.path)))
}
export function useRegional(day: number) {
  const row = catalog.regional.find((item) => item.day === day)
  if (!row) throw Error('找不到本站的章末委托。')
  return use(once(row.path, () => json<import('../regional/types').Mission>(row.path)))
}
export function useIssue(day: number) {
  const entry = catalog.press.find((e) => e.day === day)
  if (!entry) throw Error('未找到本期小报')
  return use(once(entry.path, () => json<import('../../content/press/types').Issue>(entry.path)))
}
export function useDuty(path: string) {
  return use(once(path, () => json<import('../duty/record').Assignment>(path)))
}
export function usePacket(path: string) {
  return use(once(path, () => json<import('../../content/trial/types').Packet>(path)))
}
export function useCoaching(id: string) {
  const path = catalog.tests[id].coaching
  if (!path) throw Error('没有这套卷的考后练习')
  return use(once(path, () => json<import('../study/progress').FollowUp[]>(path)))
}
export function usePaper(id: string, prior = false) {
  const key = prior ? 'legacy/' + id : id
  const row = catalog.tests[id]
  return use(
    once('exam:' + key, async () => {
      const path = prior ? row.previous : row.path
      if (!path) throw Error('没有这一版试卷')
      const questions = await json<Question[]>(path)
      putPaper(key, questions)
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
    useDictionary(primary, [...terms.values()].filter((w) => w.supplement).concat(practiceWords))
  })
  if (!full) return
  return once('dictionary:full', async () => {
    const [glosses, refs] = await Promise.all([
      Promise.all(d.contexts.map((k) => json<Word[]>(k))),
      Promise.all(d.dict.map((k) => json<ShortEntry>(k))),
    ])
    dictionaryLevel = 2
    useDictionary(primary.concat(refs.flat()), glosses.flat().concat(practiceWords))
    terms.clear()
  })
}
export function useMailbag(day: number) {
  const { path } = catalog.voice.mailbags[day - 1]
  return use(once(path, () => json<import('../postoffice/types').Mailbag>(path)))
}
export const manifest = async (file: DownloadFile, signal?: AbortSignal): Promise<ResourcePair[]> =>
  (await resource(file.path, signal)).json()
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
