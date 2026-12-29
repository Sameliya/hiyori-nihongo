// A deterministic crosswalk, with no quiz options or test-paper answers.
// Recreate it with: node --import tsx scripts/knowledge-index.ts --write
import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { papers } from '../content/press'
import { buildCabinets } from './typecase'
import { wordId, type Course } from '../src/lib/course'

const courses: Course[] = JSON.parse(readFileSync('public/library.json', 'utf8')).courses
for (const d of courses) {
  assert.equal(d.quiz[1].id, 'd' + d.day + '-1')
  assert.equal(d.quiz[1].bank, '语法')
}
const cabinets = buildCabinets()
const grammar = {
  lessons: courses.map((c) => c.grammar.name),
  news: papers.map((p) => p.notes.map((n) => n.pattern)),
}
const typecases = cabinets.map((c) =>
  c.trays.flatMap((tray) => tray.sorts.map((s) => s.glyph + wordId(s.word))),
)
assert.equal(typecases.flat().length, 2136)
for (const [name, data] of [
  ['grammar', grammar],
  ['typecases', typecases],
]) {
  const path = 'src/knowledge/' + name + '.json'
  const output = JSON.stringify(data) + '\n'
  if (process.argv.includes('--write')) writeFileSync(path, output)
  assert.equal(readFileSync(path, 'utf8'), output, path)
  console.log(name, Buffer.byteLength(output), 'bytes')
}
