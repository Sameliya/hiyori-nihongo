// Dialogue and pauses for the six N1 short papers. This module only reads
// authored text. The assembler supplies the 120 ms lead-in once per question.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Per question, in source A / B order even when B speaks first. The single
// entry in slot 2 is the guest giving the talk. Only the examiner reads the
// questions and option numbers. Keep one voice for all four possible replies.
const cast = {
  archive: [
    ['young', 'elder'], // receptionist, director
    ['tanaka', 'guide'], // screening organiser, seating coordinator
    ['chiyo'], // curator recalling the family shop
    ['clerk', 'young'], // projectionist, colleague
    ['elder', 'guide'], // proposed author, editor
    ['rin', 'guide'], // workshop partners
  ],
  design: [
    ['clerk', 'chiyo'], // assistant, shop manager
    ['young', 'elder'], // interviewer, woodworking teacher
    ['tanaka'], // tool designer
    ['guide', 'rin'], // sample owner, visitor
    ['rin', 'young'], // unpacker, colleague
    ['clerk', 'chiyo'], // assistant, shop manager
  ],
  press: [
    ['young', 'tanaka'], // journalist, editor
    ['guide', 'clerk'], // interviewer, producer referred to as 他说
    ['guide'], // feature writer
    ['chiyo', 'clerk'], // host, visitor collecting documents
    ['tanaka', 'young'], // editor, colleague asking for a change
    ['guide', 'rin'], // open-day organisers
  ],
  harvest: [
    ['young', 'tanaka'], // assistant, shop manager
    ['clerk', 'chiyo'], // visitor, fruit seller
    ['elder'], // grower sending letters with the produce
    ['rin', 'young'], // colleagues recruiting stallholders
    ['elder', 'guide'], // retailer, jam producer
    ['young', 'tanaka'], // assistant, shop manager
  ],
  museum: [
    ['clerk', 'chiyo'], // demonstration assistant, science teacher
    ['young', 'tanaka'], // volunteer, volunteer coordinator
    ['guide'], // staff member reflecting on toy instructions
    ['young', 'rin'], // colleagues swapping reception shifts
    ['guide', 'elder'], // writer, senior reviewer
    ['clerk', 'chiyo'], // scheduler, supervisor
  ],
  residency: [
    ['rin', 'chiyo'], // resident, group leader
    ['young', 'tanaka'], // new resident, mentor
    ['young'], // painter describing a wall opposite the studio
    ['young', 'rin'], // the reply uses 僕
    ['clerk', 'chiyo'], // print assistant, supervisor
    ['guide', 'elder'], // workshop planner, director
  ],
}
const numbers = ['いち。', 'に。', 'さん。', 'よん。']

// Keep the original text as the lookup / review key. Resolve ambiguous
// readings only for synthesis. These include the counters and other cases
// previously checked by READ_AS and PROBES in voice-trial.py.
const readings = {
  'trial:archive:1': { 最後の一列: '最後のいちれつ' },
  'trial:archive:2': { 行き来: 'ゆきき' },
  'trial:design:1': { 同じ物: '同じもの', 好きな物: '好きなもの' },
  'trial:design:5': { もう一脚: 'もういっきゃく' },
  'trial:press:0': { 値段の札: '値段のふだ' },
  'trial:press:1': { 録った: 'とった' },
  'trial:harvest:0': { 二個を一個: 'にこをいっこ', 半個: 'はんこ', 百枚: 'ひゃくまい' },
  'trial:harvest:3': { 何度も通った: '何度もかよった' },
  'trial:harvest:4': { 棚が空く: '棚があく' },
  'trial:harvest:5': { バスが入れない: 'バスがはいれない', 五分: 'ごふん' },
  'trial:museum:1': { 名札: 'なふだ' },
  'trial:museum:2': { 館でやった: 'かんでやった' },
  'trial:museum:4': { 一段落: 'いちだんらく' },
  'trial:residency:2': { 人っ子一人描き込まなかった: 'ひとっこひとりかきこまなかった' },
  'trial:residency:5': { 午前に回そう: '午前にまわそう' },
}

function question(key, source, voices, index) {
  const { ask, script, options } = source
  const reply = index === 3 || index === 4
  const talk = index === 2
  assert.equal(voices.length, talk ? 1 : 2, key)
  assert.equal(new Set(voices).size, voices.length, key)
  assert.equal(options !== undefined, reply, key)
  if (reply) {
    assert.equal(script.length, 1, key)
    assert.equal(options.length, numbers.length, key)
    assert.equal(new Set(options).size, numbers.length, key)
  } else if (talk) {
    assert.equal(script.length, 1, key)
  } else {
    assert.equal(new Set(script.map(([speaker]) => speaker)).size, 2, key)
  }

  const parts = []
  const edits = Object.entries(readings[key] ?? {})
  const used = new Set()
  function line(role, text, pause) {
    assert(text.trim() && !/^[ABＡＢ][:：]/u.test(text), key)
    let spoken = text.replaceAll('何ですか', 'なんですか')
    for (const [phrase, pronunciation] of edits) {
      if (!spoken.includes(phrase)) continue
      used.add(phrase)
      spoken = spoken.replaceAll(phrase, pronunciation)
    }
    parts.push(spoken === text ? { role, text, pause } : { role, text, pause, spoken })
  }

  if (!reply) line('reporter', ask, 850)
  for (const [i, [speaker, text]] of script.entries()) {
    assert(talk ? speaker === 'narrator' : speaker === 'A' || speaker === 'B', key)
    line(voices[speaker === 'B' ? 1 : 0], text, i === script.length - 1 ? 850 : 460)
  }
  line('reporter', ask, reply ? 760 : 350)
  if (reply) {
    const respondent = voices[script[0][0] === 'B' ? 0 : 1]
    for (const [i, option] of options.entries()) {
      line('reporter', numbers[i], 320)
      line(respondent, option, i === options.length - 1 ? 350 : 870)
    }
  }
  assert.equal(used.size, edits.length, 'Stale pronunciation in ' + key)
  return { key, parts }
}

/** @returns {Array<{key:string, parts:{role:string, text:string, pause:number, spoken?:string}[]}>} */
export function trialLines() {
  const source = JSON.parse(
    readFileSync(new URL('../public/trial-voice/texts.json', import.meta.url), 'utf8'),
  )
  const result = []
  for (const [packet, questions] of Object.entries(cast)) {
    assert.equal(questions.length, 6, packet)
    for (const [index, voices] of questions.entries()) {
      const key = 'trial:' + packet + ':' + index
      assert(Object.hasOwn(source, key), 'Missing short paper recording ' + key)
      result.push(question(key, source[key], voices, index))
    }
  }
  assert.equal(result.length, 36)
  assert.equal(Object.keys(source).length, result.length)
  return result
}
