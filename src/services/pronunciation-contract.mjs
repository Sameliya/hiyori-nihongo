// Numeric data only. The same wire contract runs in the browser and on the host.
// Only canonical RIFF/WAVE with a single 16-bit, 16 kHz mono PCM block is accepted.
// A recording cannot carry a second track, container metadata or trailing data.
export const sampleRate = 16000
export const maxSeconds = 30
export const maxCharacters = 240
export const maxSamples = sampleRate * maxSeconds
const header = 44
export const maxBase64 = 4 * Math.ceil((header + 2 * maxSamples) / 3)
export function validReference(text) {
  return (
    typeof text === 'string' &&
    text.length <= 2 * maxCharacters &&
    text.trim() === text &&
    Array.from(text).length <= maxCharacters &&
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) &&
    !/[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]/u.test(text)
  )
}

export function checkWav(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < header + 2 || bytes.length % 2) return 'wav'
  if (bytes.length > header + 2 * maxSamples) return 'duration'
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (
    v.getUint32(0) !== 0x52494646 || // RIFF
    v.getUint32(4, true) !== bytes.length - 8 ||
    v.getUint32(8) !== 0x57415645 || // WAVE
    v.getUint32(12) !== 0x666d7420 || // fmt
    v.getUint32(16, true) !== 16 ||
    v.getUint16(20, true) !== 1 ||
    v.getUint16(22, true) !== 1 ||
    v.getUint32(24, true) !== sampleRate ||
    v.getUint32(28, true) !== sampleRate * 2 ||
    v.getUint16(32, true) !== 2 ||
    v.getUint16(34, true) !== 16 ||
    v.getUint32(36) !== 0x64617461 || // data
    v.getUint32(40, true) !== bytes.length - header
  )
    return 'wav'
  // Reject silence and a stuck DC input. This is not a speech detector.
  let low = 32767,
    high = -32768
  for (let i = header; i < bytes.length; i += 2) {
    const sample = v.getInt16(i, true)
    low = Math.min(low, sample)
    high = Math.max(high, sample)
    if (high - low >= 90) return null
  }
  return 'silence'
}

// decodeAudioData in a 16 kHz offline context handles sample-rate conversion.
// Fold stereo channels together before clipping. Do not truncate a long take.
export function pcm16Wav(channels, rate) {
  if (
    rate !== sampleRate ||
    !Array.isArray(channels) ||
    channels.length < 1 ||
    channels.length > 2 ||
    !channels.every(
      (ch) => ch instanceof Float32Array && ch.length === channels[0].length && ch.length > 0,
    )
  )
    throw Error('wav')
  const samples = channels[0].length
  if (samples > maxSamples) throw Error('duration')
  const bytes = new Uint8Array(header + 2 * samples)
  const v = new DataView(bytes.buffer)
  v.setUint32(0, 0x52494646)
  v.setUint32(4, bytes.length - 8, true)
  v.setUint32(8, 0x57415645)
  v.setUint32(12, 0x666d7420)
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, sampleRate, true)
  v.setUint32(28, sampleRate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  v.setUint32(36, 0x64617461)
  v.setUint32(40, bytes.length - header, true)
  for (let i = 0; i < samples; i++) {
    let value = channels[0][i]
    if (channels.length === 2) value = (value + channels[1][i]) / 2
    if (!Number.isFinite(value)) throw Error('wav')
    const sample = Math.max(-1, Math.min(1, value))
    v.setInt16(header + 2 * i, Math.round(sample * (sample < 0 ? 32768 : 32767)), true)
  }
  const issue = checkWav(bytes)
  if (issue) throw Error(issue)
  return bytes
}

export function base64Wav(bytes) {
  let raw = ''
  for (let i = 0; i < bytes.length; i += 16384)
    raw += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(raw)
}

export const isScore = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
const keysOnly = (obj, keys) =>
  !!obj &&
  typeof obj === 'object' &&
  !Array.isArray(obj) &&
  Object.keys(obj).every((k) => keys.includes(k))
export const wordErrors = ['None', 'Mispronunciation', 'Omission', 'Insertion']
export const validWord = (text) =>
  typeof text === 'string' &&
  text.trim().length > 0 &&
  text.length <= 96 &&
  !/[\p{Cc}\p{Cf}\p{Cs}<>]/u.test(text)

export function validAssessment(value) {
  return (
    keysOnly(value, ['accuracy', 'fluency', 'completeness', 'overall', 'words']) &&
    isScore(value.accuracy) &&
    ['fluency', 'completeness', 'overall'].every((key) => !(key in value) || isScore(value[key])) &&
    Array.isArray(value.words) &&
    value.words.length <= 480 &&
    value.words.every(
      (word) =>
        keysOnly(word, ['text', 'error', 'accuracy']) &&
        validWord(word.text) &&
        (!('error' in word) || wordErrors.includes(word.error)) &&
        ('accuracy' in word ? isScore(word.accuracy) : word.error && word.error !== 'None'),
    )
  )
}
