// The same function runs at build time and in the client. Never normalize the
// key here: homographs and intentional variations can have different recordings.
export function bucket(text: string) {
  let value = 2166136261
  for (let n = 0; n < text.length; n++) value = Math.imul(value ^ text.charCodeAt(n), 16777619)
  return value >>> 26
}
