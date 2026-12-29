import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chapters } from '../src/story/chapters'
import { fits, postState, changePost } from '../src/story/post'
import { reasonForReturn } from '../src/story/returnSlip'

test('17 封信的每种可提交错法都有对应后果，正确寄出后不会收到错单提示', () => {
  let wrong = 0,
    right = 0
  for (const c of chapters) {
    assert.ok(existsSync('public/mementos/piece-' + c.id + '.webp'))
    assert.ok(existsSync('models/pieces/' + c.id + '.blend'))
    function tryOne(picks: number[]) {
      const { kind, choices } = c.task
      if (picks.length && (kind !== 'order' || picks.length === choices.length)) {
        const reason = reasonForReturn(c, picks)
        if (fits(c, picks)) {
          right++
          assert.equal(reason, '')
        } else {
          wrong++
          assert.ok(reason.length > 12 && reason !== c.task.hint, c.id + ' ' + picks)
          if (kind === 'pack') assert.equal(reason, reasonForReturn(c, picks.toReversed()))
        }
      }
      if (kind === 'select' && picks.length) return
      for (const i of choices.keys()) if (!picks.includes(i)) tryOne([...picks, i])
    }
    tryOne([])
  }
  assert.equal(wrong, 2892)
  assert.equal(right, 31)
})

test('信盘拖放保持唯一性，跨过空槽会依次填好，重复拖入不清空选择', () => {
  for (const c of chapters) {
    const start = postState({ drafts: {} }, c)
    const { answer, kind, choices } = c.task
    const last = kind === 'select' ? 0 : choices.length - 1
    const placed = changePost(c, start, { kind: 'place', slot: last, index: answer[0] })
    assert.deepEqual(placed.selection, [answer[0]])
    assert.equal(changePost(c, placed, { kind: 'place', slot: last, index: answer[0] }), placed)
    for (const slot of [-1, choices.length, 1.5, Number.NaN])
      assert.equal(changePost(c, start, { kind: 'place', index: answer[0], slot }), start)
    let current = start
    for (const i of answer.toReversed())
      current = changePost(c, current, { kind: 'place', slot: 0, index: i })
    assert.equal(fits(c, current.selection), true)
    const sent = changePost(c, current, { kind: 'check' })
    assert.equal(sent.sent, true)
    assert.equal(changePost(c, sent, { kind: 'place', index: 0, slot: 0 }), sent)
  }
})
