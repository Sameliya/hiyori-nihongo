export type Pt = { x: number; y: number }
export type InkMode = '描红' | '盲写'
export type Drawing = Pt[][]
type Shape = { center: Pt; radius: number }
export type InkReview = {
  ok: boolean
  note: string
  stroke?: number
  overlay?: { scale: number; dx: number; dy: number }
}

const dist = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y)
const valid = (p: Pt) => Number.isFinite(p.x) && Number.isFinite(p.y)

// Each segment contributes in proportion to the distance travelled. A pause or a faster
// pointer sampling rate must not move the centre. The second moment gives an isotropic
// scale, so a long thin stroke cannot be stretched into the expected aspect ratio.
function geometry(drawing: Drawing): Shape | null {
  let length = 0,
    x = 0,
    y = 0,
    second = 0
  for (const stroke of drawing) {
    if (stroke.length < 2 || !stroke.every(valid)) return null
    let travelled = 0
    for (let i = 1; i < stroke.length; i++) {
      const a = stroke[i - 1],
        b = stroke[i]
      const w = dist(a, b)
      x += ((a.x + b.x) * w) / 2
      y += ((a.y + b.y) * w) / 2
      second += (w * (a.x * a.x + a.x * b.x + b.x * b.x + a.y * a.y + a.y * b.y + b.y * b.y)) / 3
      travelled += w
    }
    if (travelled < 0.6) return null
    length += travelled
  }
  if (!length) return null
  const center = { x: x / length, y: y / length }
  const radius = Math.sqrt(Math.max(0, second / length - center.x ** 2 - center.y ** 2))
  return radius > 0 && Number.isFinite(radius) ? { center, radius } : null
}

export function normalizeInk(input: Drawing, expected: Drawing) {
  const actual = geometry(input),
    target = geometry(expected)
  if (!actual || !target) return null
  // One transform for every stroke of the whole glyph, including dakuten and small kana.
  const scale = actual.radius / target.radius
  const dx = actual.center.x - scale * target.center.x
  const dy = actual.center.y - scale * target.center.y
  return {
    aligned: input.map((stroke) => stroke.map((p) => ({ x: (p.x - dx) / scale, y: (p.y - dy) / scale }))),
    // Inverse transform for showing the reference over the unmodified learner strokes.
    overlay: { scale, dx, dy },
  }
}

function sample(input: Pt[], count = 40) {
  const lengths = [0]
  for (let i = 1; i < input.length; i++) lengths.push(lengths[i - 1] + dist(input[i], input[i - 1]))
  const length = lengths.at(-1)!
  let k = 1
  const pts = Array.from({ length: count }, (_, i) => {
    const at = (i * length) / (count - 1)
    while (k < lengths.length - 1 && lengths[k] < at) k++
    const p = input[k - 1],
      q = input[k] || p,
      t = (at - lengths[k - 1]) / (lengths[k] - lengths[k - 1] || 1)
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }
  })
  return { pts, length }
}

function deviation(actual: Pt[], target: Pt[], reverse = false) {
  return (
    actual.reduce((sum, p, i) => sum + dist(p, target[reverse ? target.length - 1 - i : i]), 0) /
    actual.length
  )
}

function toward(p: Pt, q: Pt) {
  const x = q.x - p.x,
    y = q.y - p.y
  const horizontal = x > 0 ? '右' : '左',
    vertical = y > 0 ? '下' : '上'
  return Math.abs(x) > Math.abs(y) * 2
    ? horizontal
    : Math.abs(y) > Math.abs(x) * 2
      ? vertical
      : horizontal + vertical
}

function compareStroke(stroke: Pt[], ideal: Pt[], blind: boolean) {
  if (stroke.length < 2 || ideal.length < 2 || !stroke.every(valid)) return '笔画太短，请连贯地写完一笔。'
  const actual = sample(stroke),
    target = sample(ideal)
  const a = actual.pts,
    b = target.pts
  const margin = Math.min(blind ? 17 : 16, (blind ? 7 : 6) + target.length * 0.2)
  const mean = deviation(a, b),
    reverse = deviation(a, b, true)
  if (reverse + 1.8 < mean && (reverse < margin || reverse < mean * 0.55)) {
    return blind ? '方向反了，起笔和收笔的位置对调试试。' : '方向反了，从红点开始顺着示范再试一次。'
  }
  if (dist(a[0], b[0]) > margin)
    return '起笔再往' + toward(a[0], b[0]) + '移一点。' + (blind ? '' : '先对准红点。')
  if (actual.length < target.length * 0.5) return '这一笔偏短，留意收笔前的走向。'
  if (actual.length > target.length * 1.8 + 3) return '笔画绕远了，试着一笔写完，不要来回补线。'
  if (dist(a.at(-1)!, b.at(-1)!) > margin + 2)
    return '收笔应再往' + toward(a.at(-1)!, b.at(-1)!) + '一些。'
  let worst = 0
  for (let i = 1; i < a.length; i++) if (dist(a[i], b[i]) > dist(a[worst], b[worst])) worst = i
  if (mean > margin * (blind ? 0.8 : 0.74) || dist(a[worst], b[worst]) > margin * 1.65) {
    const where = worst < 12 ? '前段' : worst < 28 ? '中段' : '后段'
    return where + '的弧度有偏差，向' + toward(a[worst], b[worst]) + '靠一点。'
  }
  return ''
}

// Guided strokes are judged in fixed page coordinates. Blind writing is only checked
// after the learner submits the entire character, using its shared centroid and scale.
export function assessInk(stroke: Pt[], ideal: Pt[]) {
  return compareStroke(stroke, ideal, false)
}

export function assessBlindWriting(input: Drawing, expected: Drawing, smallKana = false): InkReview {
  if (!expected.length || !input.length) return { ok: false, note: '先在空白格里写一个假名。' }
  const difference = input.length - expected.length
  if (difference !== 0)
    return {
      ok: false,
      note:
        difference < 0
          ? '还少 ' + -difference + ' 笔，看看有没有漏掉短笔或浊点。'
          : '多了 ' + difference + ' 笔，检查转弯处是否过早抬笔。',
    }
  const fit = normalizeInk(input, expected)
  if (!fit || fit.overlay.scale < 0.25 || fit.overlay.scale > 2.4)
    return { ok: false, note: '笔迹太小或超出了格子，换个大小再写一次。' }
  const { aligned, overlay } = fit
  // っ/ッ and their full-size forms intentionally share the same outline. A free
  // translation alone is fine. Flag only a full-size, high placement in the cell.
  if (smallKana && overlay.scale > 1.17 && geometry(input)!.center.y < geometry(expected)!.center.y - 10)
    return { ok: false, note: '促音要写得比普通假名小一些。把字缩小，往格子的右下方放。' }
  const samples = expected.map((stroke) => sample(stroke).pts)
  for (let i = 0; i < aligned.length; i++) {
    const reason = compareStroke(aligned[i], expected[i], true)
    if (!reason) continue
    // If this trajectory fits a different stroke substantially better, explain order
    // before giving location advice. A learner may have drawn the correct final shape.
    const points = sample(aligned[i]).pts
    const errors = samples.map((dest) => deviation(points, dest))
    const best = errors.indexOf(Math.min(...errors))
    const comment =
      best !== i && errors[best] < 9 && errors[best] + 4 < errors[i]
        ? '笔顺可能颠倒了，这一笔更接近范字的第 ' + (best + 1) + ' 笔。'
        : reason
    return { ok: false, stroke: i, overlay, note: '第 ' + (i + 1) + ' 笔 · ' + comment }
  }
  // Check how strokes meet after normalisation. In コ the base stops by the
  // first stroke's end; in ユ it continues visibly beyond that junction.
  for (let i = 1; i < aligned.length; i++) {
    for (let j = 0; j < i; j++) {
      const end = expected[i].at(-1)!,
        from = expected[j].at(-1)!
      const wanted = dist(end, from),
        observed = dist(aligned[i].at(-1)!, aligned[j].at(-1)!)
      if (wanted < 6.5 && observed > 17)
        return {
          ok: false,
          stroke: i,
          overlay,
          note: '第 ' + (i + 1) + ' 笔 · 收笔要靠近第 ' + (j + 1) + ' 笔的末端。',
        }
      if (wanted > 20 && observed < 7)
        return {
          ok: false,
          stroke: i,
          overlay,
          note:
            '第 ' +
            (i + 1) +
            ' 笔 · 收笔和第 ' +
            (j + 1) +
            ' 笔挤在了一起，往' +
            toward(from, end) +
            '再伸一些。',
        }
    }
  }
  return { ok: true, overlay, note: '笔顺和字形都接近范字。可以叠上范字，看看转折和收笔。' }
}
