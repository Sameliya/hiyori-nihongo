// The surrounding same-origin router authenticates, rate limits and caps JSON
// at 2 MiB. This adapter has no database, log sink, task queue or retry loop.
import { Buffer } from 'node:buffer'
import {
  checkWav,
  isScore,
  maxBase64,
  sampleRate,
  validAssessment,
  validReference,
  validWord,
  wordErrors,
} from '../src/services/pronunciation-contract.mjs'

const failure = (status, error) => ({ status, body: { error } })
const maxResponse = 512 * 1024

function endpointFor(base) {
  // A public Azure Speech resource host, configured by the operator alone.
  // A browser-supplied endpoint, arbitrary prefix or redirect is never used.
  if (
    typeof base !== 'string' ||
    !/^https:\/\/[a-z\d](?:[a-z\d-]{0,62}[a-z\d])?\.cognitiveservices\.azure\.com\/?$/i.test(base)
  )
    return null
  return new URL(
    '/stt/speech/recognition/conversation/cognitiveservices/v1?language=ja-JP&format=detailed',
    base,
  ).href
}

function grade(value) {
  // REST short audio returns flat attributes. Some response formats group
  // the same attributes under PronunciationAssessment. Never use Confidence,
  // a transcript similarity, or a local pitch measurement for a missing score.
  const best = value?.NBest?.[0]
  const supplied = best?.PronunciationAssessment ?? best
  if (!Array.isArray(value?.NBest) || !isScore(supplied?.AccuracyScore)) return null
  const result = { accuracy: supplied.AccuracyScore, words: [] }
  for (const [source, key] of [
    ['FluencyScore', 'fluency'],
    ['CompletenessScore', 'completeness'],
    ['PronScore', 'overall'],
  ]) {
    if (isScore(supplied[source])) result[key] = supplied[source]
  }
  if (Array.isArray(best.Words)) {
    if (best.Words.length > 480) return null
    for (const entry of best.Words) {
      if (!validWord(entry?.Word)) continue
      const fields = entry.PronunciationAssessment ?? entry
      const word = { text: entry.Word.trim() }
      if (wordErrors.includes(fields.ErrorType)) word.error = fields.ErrorType
      // An omitted word has no pronunciation to grade.
      if (word.error !== 'Omission' && isScore(fields.AccuracyScore)) word.accuracy = fields.AccuracyScore
      if (word.accuracy !== undefined || (word.error && word.error !== 'None')) result.words.push(word)
    }
  }
  return validAssessment(result) ? result : null
}

async function readResult(response) {
  if (!response.body || Number(response.headers.get('content-length')) > maxResponse) {
    await response.body?.cancel()
    throw Error('size')
  }
  let length = 0
  const chunks = []
  for await (const chunk of response.body) {
    length += chunk.length
    if (length > maxResponse) throw Error('size')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export function createPronunciationService(options = {}) {
  const endpoint = endpointFor(options.endpoint ?? process.env.AZURE_SPEECH_ENDPOINT)
  const key = options.key ?? process.env.AZURE_SPEECH_KEY
  const request = options.fetch ?? globalThis.fetch
  const enabled = Boolean(endpoint && typeof key === 'string' && /^[\x21-\x7e]{1,512}$/.test(key))
  async function handle({ method, path, body }) {
    if (path !== 'pronunciation/assess') return failure(404, 'path')
    if (method !== 'POST') return failure(405, 'method')
    if (!enabled) return failure(503, 'disabled')
    if (body?.consent !== true) return failure(400, 'consent')
    if (
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length !== 3 ||
      !['consent', 'reference', 'wav'].every((k) => Object.hasOwn(body, k))
    )
      return failure(400, 'request')
    const { reference, wav } = body
    if (!validReference(reference)) return failure(400, 'reference')
    if (typeof wav !== 'string' || !wav || wav.length % 4) return failure(400, 'wav')
    if (wav.length > maxBase64) return failure(413, 'duration')
    const bytes = Buffer.from(wav, 'base64')
    const signal = AbortSignal.timeout(15000)
    try {
      if (bytes.toString('base64') !== wav) return failure(400, 'wav')
      const issue = checkWav(bytes)
      if (issue) return failure(issue === 'silence' ? 422 : 400, issue)
      const parameters = {
        ReferenceText: reference,
        GradingSystem: 'HundredMark',
        Granularity: 'Word',
        Dimension: 'Comprehensive',
        EnableMiscue: 'True',
      }
      const response = await request(endpoint, {
        method: 'POST',
        signal,
        cache: 'no-store',
        redirect: 'error',
        credentials: 'omit',
        headers: {
          'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=' + sampleRate,
          Accept: 'application/json',
          'Ocp-Apim-Subscription-Key': key,
          'Pronunciation-Assessment': Buffer.from(JSON.stringify(parameters), 'utf8').toString('base64'),
        },
        body: bytes,
      })
      if (!response.ok) {
        await response.body?.cancel()
        return response.status === 429 ? failure(429, 'provider_busy') : failure(502, 'unavailable')
      }
      const value = await readResult(response)
      if (['NoMatch', 'InitialSilenceTimeout', 'BabbleTimeout'].includes(value?.RecognitionStatus))
        return failure(422, 'no_speech')
      if (value?.RecognitionStatus !== 'Success') return failure(502, 'unavailable')
      const report = grade(value)
      return report ? { status: 200, body: report } : failure(502, 'no_assessment')
    } catch {
      return signal.aborted ? failure(504, 'provider_timeout') : failure(502, 'unavailable')
    } finally {
      bytes.fill(0)
    }
  }
  return { enabled, handle }
}
