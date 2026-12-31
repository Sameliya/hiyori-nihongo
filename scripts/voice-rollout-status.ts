// Read-only coverage reporting. Text planning never invokes the renderer.
// Passing the release gate also requires two independent native reviews for
// every cut and the exact delivered bytes. No credentials or user data here.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Role, Tape } from './vertex-plan'
import type { ChapterPlan } from './voice-rollout-order'
import { chapterChecks } from './aivis/chapter-status.mjs'

const voices: Record<Role, string> = {
  rin: 'Puck',
  tanaka: 'Charon',
  chiyo: 'Gacrux',
  young: 'Leda',
  guide: 'Aoede',
  elder: 'Algenib',
  clerk: 'Achird',
  reporter: 'Kore',
}
const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
type Recorded = {
  sha256: string
  day: number
  group: string
  samples: number
  parts: { script: string; speaker: Role; pause: number; samples: number; input: string; take: number }[]
}
type Manifest = {
  provider: string
  rate: number
  model: string
  voices: Record<Role, string>
  sha256: string
  clips: Record<string, Recorded>
}
type Index = Record<string, [number, number]>
export type Inventory = { manifest: Manifest; index: Index; bytes: number }
export type RolloutSettings = {
  chapter?: number | string
  source?: string
  root?: string
  evidence?: unknown
  details?: boolean
}
type State = 'missing' | 'outdated' | 'unreviewed' | 'unverified' | 'approved'

function match(tape: Tape, source: Inventory) {
  const { manifest, index, bytes } = source
  const clip = manifest.clips?.[tape.key],
    range = index[tape.key]
  if (!clip || !range || !bytes) return 'missing'
  if (
    manifest.provider !== 'Vertex AI' ||
    manifest.model !== 'gemini-2.5-flash-tts' ||
    manifest.rate !== 24000 ||
    !/^[0-9a-f]{64}$/.test(manifest.sha256) ||
    !/^[0-9a-f]{64}$/.test(clip.sha256) ||
    !Array.isArray(range) ||
    range.length !== 2 ||
    !range.every(Number.isSafeInteger) ||
    range[0] < 0 ||
    range[1] <= 200 ||
    range[0] + range[1] > bytes ||
    clip.day !== tape.day ||
    clip.group !== tape.group ||
    !Array.isArray(clip.parts) ||
    clip.parts.length !== tape.parts.length ||
    !Number.isSafeInteger(clip.samples)
  )
    return 'outdated'
  let samples = 2400 // pack-vertex.py adds 35 ms before, 65 ms after
  for (const [i, line] of tape.parts.entries()) {
    const cut = clip.parts[i]
    if (
      !cut ||
      !voices[line.role] ||
      manifest.voices?.[line.role] !== voices[line.role] ||
      cut.speaker !== line.role ||
      cut.pause !== line.pause ||
      !Number.isSafeInteger(cut.samples) ||
      cut.samples <= 0 ||
      !Number.isInteger(cut.take) ||
      cut.take < 0 ||
      cut.take > 15 ||
      !/^[a-f0-9]{24}$/.test(cut.input) ||
      cut.script !== hash(line.text + '\n' + (line.spoken ?? line.text))
    )
      return 'outdated'
    samples += cut.samples + 24 * cut.pause
  }
  return clip.samples >= samples && clip.samples - samples < 96 ? 'present' : 'outdated'
}
function describe(tapes: Tape[]) {
  const parts = tapes.flatMap((t) => t.parts)
  const roles: Partial<Record<Role, number>> = {}
  const groups: Record<string, number> = {}
  for (const t of tapes) groups[t.group] = (groups[t.group] ?? 0) + 1
  for (const line of parts) roles[line.role] = (roles[line.role] ?? 0) + 1
  return {
    keys: tapes.length,
    parts: parts.length,
    characters: parts.reduce((n, v) => n + [...v.text].length, 0),
    spokenCharacters: parts.reduce((n, v) => n + [...(v.spoken ?? v.text)].length, 0),
    roles,
    groups,
  }
}
function state(tape: Tape, source: Inventory, signed: ReadonlySet<string>, verified?: Uint8Array): State {
  const status = match(tape, source)
  if (status !== 'present') return status
  if (!signed.has(tape.key)) return 'unreviewed'
  const [start, size] = source.index[tape.key]
  if (
    !verified ||
    verified[start] !== 255 ||
    hash(verified.subarray(start, start + size)) !== source.manifest.clips[tape.key].sha256
  )
    return 'unverified'
  return 'approved'
}

// Pure assessment is also used by tests with tiny, synthetic byte fixtures.
// A signed record without the matching bytes can never open a chapter.
export function assessChapters(
  plans: ChapterPlan[],
  source: Inventory,
  signed: ReadonlySet<string>,
  pack?: Uint8Array,
  details = false,
) {
  const verified =
    pack && source.bytes === pack.length && hash(pack) === source.manifest.sha256 ? pack : undefined
  return summarize(plans, (_, tape) => state(tape, source, signed, verified), details)
}

type Reviewed = { source: Inventory; signed: ReadonlySet<string>; verified?: Uint8Array }
function summarize(plans: ChapterPlan[], check: (owner: string, tape: Tape) => State, details: boolean) {
  const missing = new Map<string, Tape>()
  const states = new Map<string, State>()
  const chapters = plans.map(({ tapes, required, ...chapter }) => {
    const counts = { missing: 0, outdated: 0, unreviewed: 0, unverified: 0, approved: 0 }
    const entries = required.map(({ owner, tape, uses }) => {
      const status = check(owner, tape)
      states.set(tape.key, status)
      counts[status]++
      if (status === 'missing' || status === 'outdated') missing.set(tape.key, tape)
      return {
        key: tape.key,
        owner,
        uses,
        day: tape.day,
        group: tape.group,
        roles: tape.parts.map((p) => p.role),
        status,
      }
    })
    const complete = required.length > 0 && counts.approved === required.length
    const gap = required.filter((row) => missing.has(row.tape.key)).map((row) => row.tape)
    return {
      ...chapter,
      planned: describe(tapes),
      requiredKeys: required.length,
      gap: describe(gap),
      ...counts,
      commercial: complete ? 'open' : 'closed',
      ...(details ? { entries } : {}),
    }
  })
  return {
    chapters,
    totals: {
      planned: describe(plans.flatMap((p) => p.tapes)),
      requiredKeys: states.size,
      gap: describe([...missing.values()]),
      approved: [...states.values()].filter((v) => v === 'approved').length,
      openChapters: chapters.filter((c) => c.commercial === 'open').length,
    },
    commercial: chapters.length > 0 && chapters.every((c) => c.commercial === 'open') ? 'open' : 'closed',
  }
}

export function inventory(source = 'public/vertex-voice'): Inventory {
  const read = (file: string) =>
    existsSync(join(source, file)) ? JSON.parse(readFileSync(join(source, file), 'utf8')) : {}
  const pack = join(source, 'data.pack')
  const bytes = existsSync(pack) ? statSync(pack).size : 0
  return { manifest: read('manifest.json'), index: read('index.json'), bytes }
}

// Supplying just --source retains the old single-staging-directory mode.
// With --root, only the owning volume can satisfy a key. A copy in some
// other chapter is not what the release assembler will ship.
function lookup(options: RolloutSettings) {
  const baseline = options.source ?? 'public/vertex-voice'
  const root = options.root ?? (options.source ? undefined : 'public/vertex-journey')
  const cache = new Map<string, Inventory>()
  return (owner: string) => {
    const dir = owner === 'baseline' || !root ? baseline : join(root, owner)
    if (!cache.has(dir)) cache.set(dir, inventory(dir))
    return { dir, source: cache.get(dir)! }
  }
}

// Only unrecorded or stale scripts belong in a retake request. A missing
// review requires a human decision, never another synthesis request.
export function missingLines(plans: ChapterPlan[], input: Inventory | RolloutSettings = {}) {
  if (!('manifest' in input) && !input.source && !input.root && existsSync('public/aivis-voice')) {
    const check = chapterChecks(plans)
    const gap = new Map<string, Tape>()
    for (const p of plans)
      for (const { tape } of p.required) {
        const result = check(tape)
        if (result === 'outdated' || result === 'missing') gap.set(tape.key, tape)
      }
    return [...gap.values()]
  }
  const volume = lookup(input as RolloutSettings)
  const batches = new Map<string, Tape>()
  for (const chapter of plans)
    for (const { owner, tape } of chapter.required) {
      const source = 'manifest' in input ? input : volume(owner).source
      if (match(tape, source) !== 'present') batches.set(tape.key, tape)
    }
  return [...batches.values()]
}

function evidenceFor(bundle: unknown, owner: string) {
  if (!bundle || typeof bundle !== 'object') return null
  if ('manifestSha256' in bundle) return bundle
  return Object.hasOwn(bundle, owner) ? (bundle as Record<string, unknown>)[owner] : null
}

export async function coverage(plans: ChapterPlan[], opts: RolloutSettings = {}) {
  if (!opts.source && !opts.root && existsSync('public/aivis-voice')) {
    const check = chapterChecks(plans, opts.evidence)
    return summarize(plans, (_, tape) => check(tape), !!opts.details)
  }
  const volume = lookup(opts)
  const { approvedRecordingKeys } = await import('./' + 'native-review-evidence.mjs')
  const cache = new Map<string, Reviewed>()
  function inspect(owner: string): Reviewed {
    const existing = cache.get(owner)
    if (existing) return existing
    const { dir, source } = volume(owner)
    const signed: Set<string> = approvedRecordingKeys(source.manifest, evidenceFor(opts.evidence, owner))
    // With no sign-off the gate is closed on text evidence alone. For a
    // claimed approval verify both the full file and its exact byte range.
    let verified: Uint8Array | undefined
    if (signed.size && source.bytes) {
      const bytes = readFileSync(join(dir, 'data.pack'))
      if (bytes.length === source.bytes && hash(bytes) === source.manifest.sha256) verified = bytes
    }
    const review = { source, signed, verified }
    cache.set(owner, review)
    return review
  }
  return summarize(
    plans,
    (owner, tape) => {
      const { source, signed, verified } = inspect(owner)
      return state(tape, source, signed, verified)
    },
    !!opts.details,
  )
}
