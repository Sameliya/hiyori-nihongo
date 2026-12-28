/** Keep reading the current release during a parallel build to catch partial publishes. */
import { writeFileSync } from 'node:fs'
const root = 'http://127.0.0.1:' + (process.env.HIYORI_PORT || 5198)
const results = []
const until = Date.now() + Number(process.argv[2] || 22000)
do {
  const start = Date.now()
  try {
    const response = await fetch(root, { cache: 'no-store' })
    const html = await response.text()
    const js = html.match(/<script[^>]*src="([^"]+)"/)?.[1]
    const script = js ? await fetch(root + js, { method: 'HEAD' }) : null
    const sw = await fetch(root + '/sw.js', { method: 'HEAD' })
    results.push({
      start,
      status: response.status,
      js: script?.status || 0,
      worker: sw.status,
      ms: Date.now() - start,
    })
  } catch (e) {
    results.push({ start, error: e.message })
  }
  await new Promise((resolve) => setTimeout(resolve, 120))
} while (Date.now() < until)
const broken = results.filter((row) => row.status !== 200 || row.js !== 200 || row.worker !== 200)
writeFileSync(
  process.argv[3] || 'docs/evidence/build-serving.json',
  JSON.stringify({ count: results.length, broken, results }, null, 2),
)
console.log(results.length, 'samples,', broken.length, 'incomplete')
if (broken.length) process.exitCode = 1
