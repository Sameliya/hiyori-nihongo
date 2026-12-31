// Public, side-effect-free reader. No audio, filesystem or browser dependencies.
import { createHash } from 'node:crypto'

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const digest = (item) =>
  sha256(
    JSON.stringify(item, (_, value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, value[key]]),
          )
        : value,
    ),
  )
export const validHash = (s) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s)
export const person = (s) =>
  typeof s === 'string' ? s.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ') : ''
export const validTime = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(s)) return false
  const date = new Date(s)
  return Number.isFinite(+date) && date.toISOString() === s.replace(/(?<!\.\d{3})Z$/, '.000Z')
}

// A changed voice assignment must invalidate a sign-off even if a pack was
// accidentally published with the old byte range. Include the *selected*
// takes, script hashes, offsets in the clip, and measured accent metadata.
export function clipSignature(manifest, key) {
  const { model, provider, rate, voices, clips } = manifest
  const clip = clips[key]
  return digest({
    key,
    model,
    provider,
    rate,
    clip,
    cast: clip.parts.map((p) => voices[p.voice ?? p.speaker]),
  })
}

function validSignoff(entry, index) {
  return (
    entry?.part === index &&
    validHash(entry.version) &&
    person(entry.reviewer) &&
    person(entry.verifier) &&
    person(entry.reviewer) !== person(entry.verifier) &&
    validTime(entry.reviewedAt) &&
    validTime(entry.verifiedAt) &&
    Date.parse(entry.reviewedAt) <= Date.parse(entry.verifiedAt)
  )
}

// This is an integrity check for an export of the ledger, not a certificate of
// reviewer identity. Only trust evidence regenerated from the assigned ledger.
export function approvedRecordingKeys(manifest, evidence) {
  const empty = new Set()
  if (
    !manifest?.clips ||
    !manifest.voices ||
    evidence?.version !== 1 ||
    !Array.isArray(evidence.recordings) ||
    evidence.manifestSha256 !== digest(manifest)
  )
    return empty
  const keys = new Set()
  for (const record of evidence.recordings) {
    const key = record?.key
    if (typeof key !== 'string' || !Object.hasOwn(manifest.clips, key) || keys.has(key)) return empty
    const clip = manifest.clips[key]
    if (
      !validHash(clip?.sha256) ||
      !Array.isArray(clip.parts) ||
      !clip.parts.length ||
      !Array.isArray(record.parts) ||
      record.sha256 !== clip.sha256 ||
      record.parts.length !== clip.parts.length ||
      record.signature !== clipSignature(manifest, key) ||
      !record.parts.every(validSignoff)
    )
      return empty
    keys.add(key)
  }
  return keys
}

export function makeEvidence(manifest, rows, state, pack = 'public/vertex-voice/data.pack') {
  const groups = new Map()
  for (const row of rows) {
    if (row.mode !== 'audio' || row.pack !== pack) continue
    if (!groups.has(row.key)) groups.set(row.key, [])
    groups.get(row.key).push(row)
  }
  const recordings = []
  for (const [key, segments] of groups) {
    const clip = manifest.clips[key]
    const signature = clipSignature(manifest, key)
    if (
      clip.parts.length !== segments.length ||
      !segments.every(
        (r, i) =>
          r.part === i &&
          r.sha256 === clip.sha256 &&
          r.clipSignature === signature &&
          state.get(r.id)?.status === 'approved' &&
          state.get(r.id)?.version === r.version,
      )
    )
      continue
    const parts = segments.map(({ id, part, version }) => {
      const { reviewer, reviewedAt, verifier, verifiedAt } = state.get(id)
      return { part, version, reviewer, reviewedAt, verifier, verifiedAt }
    })
    recordings.push({ key, sha256: clip.sha256, signature, parts })
  }
  const evidence = { version: 1, manifestSha256: digest(manifest), recordings }
  if (approvedRecordingKeys(manifest, evidence).size !== recordings.length)
    throw Error('审听凭据与当前录音清单不一致')
  return evidence
}
