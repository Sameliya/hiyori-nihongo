// Normal recordings keep their original lookup key, including punctuation.
// Named takes and natural slow takes are never addresses for arbitrary input.
export type CastVoice = 'nise' | 'kohaku' | 'mao'
export type TakeSpeed = 0.8 | 1
export function takeKey(text: string, speed: TakeSpeed, voice?: CastVoice) {
  return !voice && speed === 1 ? text : 'take:' + (voice ?? 'auto') + ':' + speed + ':' + text
}
