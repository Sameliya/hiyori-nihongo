export const sampleRate: number
export const maxSeconds: number
export const maxCharacters: number
export const maxSamples: number
export const maxBase64: number
export function validReference(text: unknown): text is string
export function checkWav(bytes: Uint8Array): 'duration' | 'wav' | 'silence' | null
export function pcm16Wav(channels: Float32Array[], rate: number): Uint8Array
export function base64Wav(bytes: Uint8Array): string
export function isScore(value: unknown): value is number
export function validWord(text: unknown): text is string
export const wordErrors: readonly ['None', 'Mispronunciation', 'Omission', 'Insertion']
export type WordAssessment = { text: string; error?: (typeof wordErrors)[number]; accuracy?: number }
export type Assessment = {
  accuracy: number
  fluency?: number
  completeness?: number
  overall?: number
  words: WordAssessment[]
}
export function validAssessment(value: unknown): value is Assessment
