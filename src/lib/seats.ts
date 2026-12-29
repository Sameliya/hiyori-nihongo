import { changedClock, independentPaper, isFull, recordingKeys } from './editions'
import { grade, stages, examDay } from './exam'
import { questionPool, type Question } from './course'
import { logEvent, mistake, fix, type Profile, type Sitting } from './profile'
export function newSitting(id: string, timed: boolean, at = Date.now()): Sitting {
  const questions = questionPool(id)
  return {
    id,
    ...(id.startsWith('boss') && questions[0]?.id.startsWith('weekly-') ? { weekly: 2 as const } : {}),
    timed,
    index: 0,
    flagged: [],
    played: [],
    answers: questions.map(() => -1),
    seconds: questions.map(() => 0),
    stage: 0,
    break: false,
    start: at,
    deadline: at + stages(id)[0].minutes * 60000,
    seed: Math.floor(Math.random() * 2147483646),
  }
}
export const stageIndices = (a: Sitting, qs: Question[]) =>
  qs.flatMap((q, i) => (!a.timed || stages(a.id)[a.stage].banks.includes(q.bank) ? [i] : []))
export function weekComplete(a: Sitting, paper: Question[]) {
  return (
    !a.weekly ||
    (a.answers.length === paper.length &&
      paper.every((q, i) => a.answers[i] >= 0 && (q.bank !== '听力' || a.played.includes(i))))
  )
}
export function updateExam(p: Profile, id: string, when = Date.now(), track?: string) {
  const a = p.attempts[id]
  if (!a || a.break) return
  const paper = questionPool(id, id.startsWith('boss') && !a.weekly)
  const blocks = stages(id)
  if (a.timed && a.stage + 1 < blocks.length) {
    a.stage++
    a.break = true
    a.index = stageIndices(a, paper)[0]
    return
  }
  if (changedClock(a, track)) a.trackChanged = true
  // Keep raw practice points available for reviewing the original answer sheet.
  // A full-paper award also requires independent, uninterrupted listening evidence.
  const raw = grade(id, paper, a.answers)
  const { score, right } = raw
  const passed = raw.passed && (!isFull(id) || independentPaper(a)) && weekComplete(a, paper)
  const day = examDay(id)
  p.scores.unshift({
    id,
    sitting: {
      ...a,
      answers: [...a.answers],
      flagged: [...a.flagged],
      played: [...a.played],
      seconds: [...a.seconds],
    },
    at: when,
    score,
    passed,
    right,
  })
  paper.forEach((q, i) => {
    const key = 'exam:' + id + ':' + q.id
    const ans = a.answers[i]
    const credible = (!isFull(id) && !a.weekly) || q.bank !== '听力' || a.played.includes(i)
    logEvent(p, key, q.bank, ans === 0 && credible, 2, q.day || day, '考试', a.seconds[i], when)
    if (ans === 0) {
      if (credible) fix(p, key)
    } else mistake(p, questionError(q, ans, key, q.day || day), when)
  })
  if (passed)
    logEvent(p, 'pass:' + id, '语法', true, id.includes('boss') ? 45 : 120, day, '过关', 0, when)
  delete p.attempts[id]
}
export function questionError(q: Question, ans: number, id: string, day: number) {
  return {
    id,
    day,
    skill: q.bank,
    prompt: q.prompt,
    given: q.answers[ans] ?? '未作答',
    answer: q.answers[0],
    why: q.why,
    material: q.material,
    options: q.answers,
    audio: q.bank === '听力' ? recordingKeys(q)[0] : '',
  }
}
