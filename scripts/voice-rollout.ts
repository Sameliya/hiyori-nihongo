// The studio and the chapter report read the same orders. Importing an
// order must not run the CLI or depend on already published recordings.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { rolloutLines, rolloutPlan, selectChapters } from './voice-rollout-order'
import { coverage, missingLines, type RolloutSettings } from './voice-rollout-status'
export * from './voice-rollout-order'
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'))

export function rolloutReport(options: RolloutSettings = {}) {
  return coverage(selectChapters(rolloutPlan(), options.chapter), options)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      root: { type: 'string' },
      chapter: { type: 'string' },
      report: { type: 'boolean' },
      details: { type: 'boolean' },
      evidence: { type: 'string' },
      source: { type: 'string' },
      commercial: { type: 'boolean' },
      missing: { type: 'boolean' },
    },
  })
  if (values.missing) {
    if (values.commercial || values.evidence || values.report || values.details)
      throw Error('--missing emits a plan and cannot be used with review options')
    console.log(
      JSON.stringify(
        missingLines(selectChapters(rolloutPlan(), values.chapter), {
          source: values.source,
          root: values.root,
        }),
      ),
    )
  } else if (
    values.chapter &&
    !(values.report || values.commercial || values.details || values.evidence)
  ) {
    if (values.source || values.root) throw Error('Use --missing or --report with --source or --root')
    console.log(JSON.stringify(rolloutLines(values.chapter)))
  } else {
    const report = await rolloutReport({
      chapter: values.chapter,
      source: values.source,
      root: values.root,
      details: values.details,
      evidence: values.evidence ? read(values.evidence) : undefined,
    })
    console.log(JSON.stringify(report, null, 2))
    if (values.commercial && report.commercial !== 'open') process.exitCode = 1
  }
}
