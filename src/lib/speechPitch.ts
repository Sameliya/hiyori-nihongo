// Pitch periods are estimated locally using a cumulative-mean normalized difference
// (YIN, de Cheveigné & Kawahara 2002, DOI 10.1121/1.1458024). Nothing leaves the page.
export type PitchFrame = { time: number; hz: number | null; rms: number }
export type PitchTrace = {
  frames: PitchFrame[]
  duration: number
  start: number
  span: number
  median: number
  voiced: number
}

const lowHz = 65,
  highHz = 550
const noiseFloor = 0.0028
export const pitchHop = 0.024

// Use the same short window for the live microphone and decoded clips. Averaging
// adjacent samples before decimation keeps this inexpensive at device sample rates.
export class PitchProbe {
  readonly window: number
  private readonly step: number
  private readonly rate: number
  private readonly minLag: number
  private readonly maxLag: number
  private readonly samples: Float32Array
  private readonly difference: Float32Array

  constructor(sampleRate: number) {
    if (!Number.isFinite(sampleRate) || sampleRate < 4000) throw Error('Unsupported audio sample rate')
    this.step = Math.max(1, Math.round(sampleRate / 8000))
    this.rate = sampleRate / this.step
    this.minLag = Math.max(2, Math.floor(this.rate / highHz))
    this.maxLag = Math.ceil(this.rate / lowHz)
    this.samples = new Float32Array(Math.round(this.rate * 0.052))
    this.window = this.samples.length * this.step
    this.difference = new Float32Array(this.maxLag + 2)
  }

  read(data: Float32Array, time: number, offset = data.length - this.window): PitchFrame {
    if (offset < 0 || offset + this.window > data.length) return { time, hz: null, rms: 0 }
    const signal = this.samples
    let mean = 0,
      power = 0
    for (let i = 0; i < signal.length; i++) {
      let value = 0
      for (let j = 0; j < this.step; j++) value += data[offset + i * this.step + j]
      value /= this.step
      signal[i] = value
      mean += value
      power += value * value
    }
    const rms = Math.sqrt(Math.max(0, power / signal.length - (mean / signal.length) ** 2))
    if (!Number.isFinite(rms) || rms < noiseFloor) return { time, hz: null, rms: rms || 0 }

    const count = signal.length - this.maxLag - 1
    const values = this.difference
    let sum = 0,
      best = 0
    values[0] = 1
    for (let lag = 1; lag <= this.maxLag + 1; lag++) {
      let diff = 0
      for (let i = 0; i < count; i++) {
        const delta = signal[i] - signal[i + lag]
        diff += delta * delta
      }
      sum += diff
      values[lag] = sum > 0 ? (diff * lag) / sum : 1
      const i = lag - 1
      if (i < this.minLag || values[i] > values[i - 1] || values[i] >= values[i + 1]) continue
      if (!best || values[i] < values[best]) best = i
      if (values[i] < 0.15) break
    }
    // Never connect an unvoiced consonant, room noise or a pause to a guessed note.
    if (!best || values[best] > 0.25) return { time, hz: null, rms }
    const left = values[best - 1],
      middle = values[best],
      right = values[best + 1]
    const nudge = (left - right) / (2 * (left + right - 2 * middle) || 1)
    const hz = this.rate / (best + nudge)
    return { time, hz: hz >= lowHz && hz <= highHz ? hz : null, rms }
  }
}

function median(values: number[]) {
  const n = values.length
  if (!n) return 0
  values.sort((a, b) => a - b)
  return (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2
}

export function makeTrace(raw: PitchFrame[], duration: number): PitchTrace {
  // Suppress isolated octave flips, without manufacturing values across gaps.
  const frames = raw.map((frame, i) => {
    const before = raw[i - 1]?.hz,
      next = raw[i + 1]?.hz
    if (!frame.hz || !before || !next) return frame
    return { ...frame, hz: median([before, frame.hz, next]) }
  })
  const voiced = frames.filter((p) => p.hz !== null)
  const start = voiced[0]?.time ?? 0
  return {
    frames,
    duration,
    start,
    span: Math.max(pitchHop, (voiced.at(-1)?.time ?? duration) - start),
    median: median(voiced.map((p) => p.hz!)),
    voiced: voiced.length,
  }
}

export function relativePitch(hz: number, base: number) {
  return 12 * Math.log2(hz / base)
}

export async function analyseAudio(blob: Blob, signal: AbortSignal): Promise<PitchTrace> {
  const context = new OfflineAudioContext(1, 1, 16000)
  const decoded = await context.decodeAudioData(await blob.arrayBuffer())
  signal.throwIfAborted()
  const raw = decoded.getChannelData(0)
  const rate = decoded.sampleRate
  const probe = new PitchProbe(rate)
  const hop = Math.round(pitchHop * rate)
  const result: PitchFrame[] = []
  // Let clicks and audio playback through, even when reviewing a long take on a phone.
  let last = performance.now()
  for (let start = 0; start + probe.window <= raw.length; start += hop) {
    if (performance.now() - last > 10) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      signal.throwIfAborted()
      last = performance.now()
    }
    result.push(probe.read(raw, (start + probe.window / 2) / rate, start))
  }
  return makeTrace(result, decoded.duration)
}

// Compare broad portions of the utterance, not isolated phonemes. Two recordings
// can have very different vocal registers and timing even with identical intonation.
export function listeningTip(reference: PitchTrace | null, own: PitchTrace, speed = 1) {
  if (own.voiced < 5) return '没有听到足够清晰的有声片段。靠近麦克风，自然地再读一遍。'
  if (!reference || reference.voiced < 5) return '回放时，听听哪几拍升高了，哪几拍又落了下来。'
  const ratio = (own.span * speed) / reference.span
  if (ratio < 0.55) return '你的发声时间明显更短。听完范读，确认每句话都跟读了，再对照起伏。'
  if (ratio > 1.9) return '两段发声时长相差较大。可以放慢范读，先对齐每句的停顿。'
  const regions = ['开头', '前半段', '中间', '后半段', '结尾']
  let widest = 0,
    region = ''
  for (let n = 0; n < regions.length; n++) {
    const around = (trace: PitchTrace) =>
      trace.frames.flatMap((p) => {
        const pos = Math.min(
          regions.length - 1,
          Math.floor(((p.time - trace.start) * regions.length) / trace.span),
        )
        return p.hz && pos === n ? [relativePitch(p.hz, trace.median)] : []
      })
    const first = around(reference),
      second = around(own)
    if (Math.min(first.length, second.length) < 3) continue
    const difference = median(second) - median(first)
    if (Math.abs(difference) > Math.abs(widest)) {
      widest = difference
      region = regions[n]
    }
  }
  if (region && Math.abs(widest) > 2)
    return (
      '先听' +
      region +
      '。按各自的声线看，你这段比范读' +
      (widest > 0 ? '偏高' : '偏低') +
      '，对照停顿再读一遍。'
    )
  return '回放时留意句尾的高低变化，再听听长音和促音各占了几拍。'
}
