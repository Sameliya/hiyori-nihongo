import type { Course } from '../lib/course'
import type { Session } from './session'

// Reopen the page the traveller actually wrote. During a replay the notebook
// keeps the complete earlier entry until the player finishes the new route.
export function afterword(lesson: Course, s?: Session | null) {
  if (!s?.firstRun) return
  const story = s.history.length === 4 ? s.history : s.firstRun
  switch (lesson.day) {
    case 1:
      return (
        story[0].last +
        '的旅客接过了车票。' +
        (story[1].last === '听林的留言'
          ? '林的报名卡上写着「留学生」。'
          : '田中的报名卡上写着「日本語の先生」。') +
        '小晴把票根夹在了这一页。'
      )
    case 2:
      return (
        (story[1].last === '林' ? '林自己拿回了' : '店员替林取回了') +
        story[0].last +
        '。拿着伞的人说「これ」，对面的人说「それ」。伞没动，换了个人开口。'
      )
    case 7:
      return '师傅把最后一个饭团包好，招呼大家挪一挪。先来的人给晚到的人留了个位子。'
    case 91:
      return '两张票递过窗口。一个人看演员的手，另一个人看观众席，散场后再把看到的细节拼起来。'
    default:
      return lesson.trip?.ending
  }
}
