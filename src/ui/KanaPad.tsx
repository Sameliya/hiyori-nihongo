import { useState } from 'react'
import { Delete, Keyboard } from 'lucide-react'
import { toHiragana } from 'wanakana'
import './kanapad.css'
export const kanaRows = [
  'あいうえおゔ',
  'かきくけこがぎぐげご',
  'さしすせそざじずぜぞ',
  'たちつてとだぢづでど',
  'なにぬねの',
  'はひふへほばびぶべぼぱぴぷぺぽ',
  'まみむめも',
  'やゆよ',
  'らりるれろ',
  'わをん',
  'ぁぃぅぇぉゃゅょっゎ',
]
export function KanaPad({
  value,
  change,
  disabled = false,
  limit = 32,
}: {
  value: string
  change: (text: string) => void
  disabled?: boolean
  limit?: number
}) {
  const [expanded, show] = useState(false)
  const [row, choose] = useState(0)
  const text = value.replace(/[a-zA-Z'-]+/g, (s) => toHiragana(s.toLowerCase()))
  const add = (key: string) => change((value + key).slice(0, limit))
  return (
    <div className="kana-pad">
      <div className="pad-toggle">
        <button
          className="link"
          type="button"
          aria-expanded={expanded}
          disabled={disabled}
          onClick={() => show(!expanded)}
        >
          <Keyboard size={16} />
          {expanded ? '收起键盘' : '假名键盘'}
        </button>
        {text !== value && (
          <button
            type="button"
            disabled={disabled}
            className="link"
            onClick={() => change(text.slice(0, limit))}
          >
            转为「{text}」
          </button>
        )}
      </div>
      {expanded && (
        <div role="group" aria-label="假名键盘" lang="ja" className="pad-open">
          <div className="pad-rows">
            {kanaRows.map((chars, i) => (
              <button
                key={chars}
                type="button"
                aria-pressed={i === row}
                disabled={disabled}
                onClick={() => choose(i)}
              >
                {i === 10 ? '小字' : chars[0] + '行'}
              </button>
            ))}
            <button
              type="button"
              aria-label="删掉末字"
              disabled={disabled || !value}
              onClick={() => change(value.slice(0, -1))}
            >
              <Delete size={18} />
            </button>
          </div>
          <div className="pad-keys">
            {[...kanaRows[row]].map((c) => (
              <button
                type="button"
                key={c}
                disabled={disabled || value.length >= limit}
                onClick={() => add(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="pad-extra">
            {[...'んっーゃゅょ'].map((c) => (
              <button
                type="button"
                key={c}
                disabled={disabled || value.length >= limit}
                onClick={() => add(c)}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
