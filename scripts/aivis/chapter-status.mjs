import { readFileSync, existsSync } from 'node:fs'
import { approvedRecordingKeys } from '../native-review-evidence.mjs'
import { inventory } from './plan.mjs'
import { verifyVolume } from './library.mjs'

// One production volume can contain many chapters. Check its actual bytes
// once, bind sign-offs to the current cast and never count ASR as a review.
export function chapterChecks(plans, evidence, root = 'public/aivis-voice') {
  const { entries } = inventory()
  const needs = new Set(plans.flatMap((p) => p.required.map(({ tape }) => tape.key)))
  const groups = Map.groupBy([...entries.values()], (t) => t.volume)
  const results = new Map()
  let revision
  for (const [name, tapes] of groups) {
    const selected = tapes.filter((t) => needs.has(t.key))
    if (!selected.length) continue
    const read = (file) => JSON.parse(readFileSync(root + '/' + name + '/' + file + '.json', 'utf8'))
    if (!existsSync(root + '/' + name + '/manifest.json')) continue
    try {
      const meta = read('manifest'),
        index = read('index')
      verifyVolume(tapes, meta, index, readFileSync(root + '/' + name + '/data.pack'))
      const model = JSON.stringify(meta.voices)
      revision ??= model
      if (model !== revision) throw Error('Mixed voices')
      const verified = approvedRecordingKeys(meta, evidence?.[name] ?? evidence)
      for (const t of selected) results.set(t.key, verified.has(t.key) ? 'approved' : 'unreviewed')
    } catch {
      for (const t of selected) results.set(t.key, 'outdated')
    }
  }
  return (tape) => {
    const expected = entries.get(tape.key)
    if (!expected || !results.has(tape.key)) return 'missing'
    if (expected.parts.map((p) => p.text).join('') !== tape.parts.map((p) => p.text).join(''))
      return 'outdated'
    return results.get(tape.key)
  }
}
