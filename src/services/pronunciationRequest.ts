import {
  type Assessment,
  base64Wav,
  pcm16Wav,
  validAssessment,
  validReference,
} from './pronunciation-contract.mjs'

export type PreparedTake = { rate: number; channels: Float32Array[] }
export type AssessmentPayload = { consent: true; reference: string; wav: string }

// Keep the boundary explicit and injectable. No recording, playback, automatic
// retry or storage is initiated here. The caller owns an individual take.
export async function assessTake(
  consent: boolean,
  reference: string,
  signal: AbortSignal,
  decode: () => Promise<PreparedTake>,
  submit: (body: AssessmentPayload, signal: AbortSignal) => Promise<unknown>,
): Promise<Assessment> {
  if (consent !== true) throw Error('consent')
  if (!validReference(reference)) throw Error('reference')
  signal.throwIfAborted()
  const { channels, rate } = await decode()
  signal.throwIfAborted()
  // Neither a local pitch trace nor prior takes belong in this request.
  const bytes = pcm16Wav(channels, rate)
  let wav: string
  try {
    wav = base64Wav(bytes)
  } finally {
    bytes.fill(0)
  }
  signal.throwIfAborted()
  const value = await submit({ consent: true, reference, wav }, signal)
  signal.throwIfAborted()
  if (!validAssessment(value)) throw Error('no_assessment')
  return value
}
