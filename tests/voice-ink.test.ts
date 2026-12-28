import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assessBlindWriting, assessInk, normalizeInk, type Drawing } from '../src/lib/ink'
import {
  PitchProbe,
  makeTrace,
  listeningTip,
  relativePitch,
  type PitchFrame,
} from '../src/lib/speechPitch'

const yShape: Drawing = [
  [
    { x: 22, y: 15 },
    { x: 50, y: 40 },
    { x: 76, y: 49 },
  ],
  [
    { x: 79, y: 12 },
    { x: 46, y: 68 },
    { x: 24, y: 83 },
  ],
  [
    { x: 83, y: 60 },
    { x: 89, y: 69 },
  ],
]

test('盲写按整字重心等比对齐，描红仍检查固定起笔位置', () => {
  for (const [scale, x, y] of [
    [0.62, 27, 12],
    [0.8, 20, 34],
    [1.21, -9, -3],
    [1, 19, 15],
  ]) {
    const moved = yShape.map((line) => line.map((p) => ({ x: p.x * scale + x, y: p.y * scale + y })))
    const fit = normalizeInk(moved, yShape)!
    assert.ok(Math.abs(fit.overlay.scale - scale) < 1e-6)
    assert.ok(Math.abs(fit.overlay.dx - x) < 1e-6 && Math.abs(fit.overlay.dy - y) < 1e-6)
    assert.ok(assessBlindWriting(moved, yShape).ok)
  }
  assert.match(
    assessInk(
      yShape[0].map((p) => ({ ...p, x: p.x + 22 })),
      yShape[0],
    ),
    /起笔/,
  )
})

test('检查整字的笔顺、相对位置和方向，不逐笔套正', () => {
  const [a, b, c] = yShape
  assert.match(assessBlindWriting([a, b], yShape).note, /还少 1 笔/)
  assert.match(assessBlindWriting([a, b, c, c], yShape).note, /多了 1 笔/)
  assert.match(assessBlindWriting([b, a, c], yShape).note, /笔顺/)
  assert.match(assessBlindWriting([a, b.slice().reverse(), c], yShape).note, /第 2 笔.*方向/)
  assert.ok(!assessBlindWriting([a, b, c.map((p) => ({ ...p, y: p.y - 36 }))], yShape).ok)
  assert.ok(
    !assessBlindWriting(
      [
        [
          { x: 1, y: 1 },
          { x: 1, y: 1 },
        ],
        b,
        c,
      ],
      yShape,
    ).ok,
  )
  assert.ok(
    !assessBlindWriting(
      [
        [
          { x: NaN, y: 0 },
          { x: 0, y: 0 },
        ],
        b,
        c,
      ],
      yShape,
    ).ok,
  )
})

test('归一化不依赖笔速，短促笔画不淹没在长笔画里', () => {
  const [a, b, c] = yShape
  const slow = [...Array(60).fill(a[0]), ...a]
  const review = assessBlindWriting([slow, b, c], yShape)
  assert.equal(review.ok, true)
  assert.ok(Math.abs(review.overlay!.scale - 1) < 1e-7)
  assert.ok(!assessBlindWriting([slow, b, c.slice().reverse()], yShape).ok)
})

test('音高检测器跨采样率识别声带基频与谐波，静音和无调噪声保持留白', () => {
  let seed = 101
  function noise() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647 - 0.5
  }
  for (const rate of [8000, 16000, 44100, 48000, 96000]) {
    const probe = new PitchProbe(rate)
    const silent = new Float32Array(probe.window)
    assert.equal(probe.read(silent, 0).hz, null)
    assert.equal(probe.read(silent.map(noise), 0).hz, null)
    assert.equal(probe.read(silent.fill(0.1), 0).hz, null)
    for (const hz of [75, 120, 187, 245, 360, 488]) {
      const sound = silent.map((_, i) => {
        const phase = (2 * Math.PI * i * hz) / rate
        return (
          0.27 * Math.sin(phase) +
          0.45 * Math.sin(phase * 2) +
          0.14 * Math.sin(phase * 3) +
          0.015 * noise()
        )
      })
      const result = probe.read(sound, 0)
      assert.ok(
        result.hz && Math.abs(result.hz - hz) / hz < 0.015,
        `${rate} Hz input ${hz} detected ${result.hz}`,
      )
    }
  }
})

test('比较相对音高与局部偏差，保留中间停顿与自然声线差异', () => {
  const trace = (base: number, ending: number) => {
    const raw: PitchFrame[] = Array.from({ length: 100 }, (_, i) => ({
      time: i * 0.025,
      hz: i > 30 && i < 40 ? null : i < 75 ? base : ending,
      rms: 0.3,
    }))
    return makeTrace(raw, 2.5)
  }
  assert.ok(Math.abs(relativePitch(240, 200) - relativePitch(120, 100)) < 1e-8)
  assert.equal(trace(200, 240).frames[35].hz, null)
  assert.match(listeningTip(trace(200, 170), trace(125, 160)), /结尾.*偏高/)
  assert.doesNotMatch(listeningTip(trace(200, 240), trace(100, 120)), /偏高|偏低/)
  assert.match(listeningTip(null, makeTrace([], 1)), /清晰/)
})
