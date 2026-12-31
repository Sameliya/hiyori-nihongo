import { Volume2, Square } from 'lucide-react'
import { createContext, useContext } from 'react'
import { play, stop, useAudio } from '../lib/voice'

// Only the lesson's published source keys are eligible. A matching sentence
// elsewhere (e.g. an exam, saved answer or editable exercise) stays local.
export const LessonReadings = createContext<ReadonlySet<string> | null>(null)
export function useLessonSpeech(text: string) {
  return !!useContext(LessonReadings)?.has(text)
}

export function AudioButton({
  text,
  label = '朗读',
  speed = 1,
  icon = false,
}: {
  text: string
  label?: string
  speed?: number
  icon?: boolean
}) {
  const active = useAudio() === text
  const speech = useLessonSpeech(text)
  return (
    <button
      type="button"
      className={`sound ${icon ? 'icon' : ''} ${active ? 'active' : ''}`}
      aria-label={active ? '停止播放' : label}
      title={active ? '停止播放' : label}
      onClick={() => (active ? stop() : void play(text, { speed, speech: speech ? {} : undefined }))}
    >
      {active ? <Square size={16} fill="currentColor" /> : <Volume2 size={18} />}
      {!icon && (active ? '停止' : label)}
    </button>
  )
}
