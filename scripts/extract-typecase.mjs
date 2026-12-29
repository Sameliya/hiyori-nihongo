/** Extract only the single code point identifying each character in the Cabinet list.
 * node scripts/extract-typecase.mjs <downloaded index.html> [--write]
 * https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/kanji/joyokanjisakuin/
 * Discard all source prose, readings, examples, variants and ordering.
 */
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
const source = new TextDecoder('shift_jis', { fatal: true }).decode(readFileSync(process.argv[2]))
const glyphs = [...source.matchAll(/<font size="7">([^<]+)<\/font>/gi)].map(([, text]) =>
  text.replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n) =>
    String.fromCodePoint(Number(n.startsWith('x') ? '0' + n : n)),
  ),
)
assert.equal(glyphs.length, 2136)
assert.equal(new Set(glyphs).size, 2136)
assert.ok(glyphs.every((g) => /^\p{Script=Han}$/u.test(g)))
const result = glyphs.sort((a, b) => a.codePointAt(0) - b.codePointAt(0)).join('') + '\n'
const file = 'content/typecase/joyo.txt'
if (process.argv.includes('--write')) writeFileSync(file, result)
else assert.equal(readFileSync(file, 'utf8'), result)
console.log('Checked', glyphs.length, 'distinct characters')
