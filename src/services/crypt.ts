import { strToU8, strFromU8, zlibSync, unzlibSync } from 'fflate'
import { z } from 'zod'
import { slotCount, reunite, sections, baselineSections, equal, type share } from './replica'
import type { Access } from './api'

type Diary = ReturnType<typeof share>
type Keys = Pick<Access, 'account' | 'key'>
export type Part = { slot: number; cipher: string }
export type Copy = { version: number; at: number; parts: Part[] }
const bytes = (s: string) => Uint8Array.from(atob(s), (v) => v.charCodeAt(0))
const encoded = (data: Uint8Array) => {
  let text = ''
  for (let i = 0; i < data.length; i += 16384) text += String.fromCharCode(...data.subarray(i, i + 16384))
  return btoa(text)
}
const secret = () =>
  encoded(crypto.getRandomValues(new Uint8Array(32)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
export const newCode = () => ['HY1', secret(), secret()].join('.')
export async function keysFromCode(input: string) {
  const code = input.trim().replace(/\s/g, '')
  const found = /^HY1\.([a-zA-Z0-9_-]{43})\.([a-zA-Z0-9_-]{43})$/.exec(code)
  if (!found) throw Error('请输入完整的 HY1 恢复码。')
  const key = await crypto.subtle.importKey(
    'raw',
    bytes(found[2].replace(/-/g, '+').replace(/_/g, '/')),
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt'],
  )
  return { proof: found[1], key }
}
const version = z.int().nonnegative()
export const loginSchema = z.strictObject({
  account: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  revoke: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  expires: version,
  version,
})
export const receipt = z.strictObject({ version, at: version })
const partsSchema = z
  .array(
    z.strictObject({
      slot: z.int().nonnegative().lt(slotCount),
      cipher: z
        .string()
        .min(40)
        .max(10 * 1024 * 1024),
    }),
  )
  .max(slotCount)
export const copied = receipt
  .extend({ parts: partsSchema })
  .refine((v) => new Set(v.parts.map((p) => p.slot)).size === v.parts.length)
const fail = () => Error('无法验证云存档。请核对恢复码和应用版本，本机记录已保留。')
export function foldCopy(prior: Copy | undefined, raw: unknown): Copy {
  const parsed = copied.safeParse(raw)
  if (!parsed.success) throw fail()
  const latest = parsed.data
  const version = prior?.version ?? 0
  if (latest.version < version || (latest.version === version) !== (latest.parts.length === 0))
    throw fail()
  if (!latest.version) return latest
  const byId = new Map(prior?.parts.map((p) => [p.slot, p]))
  for (const part of latest.parts) byId.set(part.slot, part)
  if (byId.size !== slotCount) throw fail()
  return { ...latest, parts: Array.from(byId.values()).sort((a, b) => a.slot - b.slot) }
}
const limit = 64 * 1024 * 1024
const aad = (account: string, slot: number) =>
  new TextEncoder().encode('hiyori/cloud/1/' + account + '/' + slot)
async function encode(row: string, slot: number, { account, key }: Keys): Promise<Part> {
  const payload = strToU8(row)
  if (payload.length > limit) throw Error('这一部分进度超过了同步上限。请导出本机备份。')
  const packed = zlibSync(payload, { level: 1 })
  const plaintext = new Uint8Array(packed.length + 4)
  new DataView(plaintext.buffer).setUint32(0, payload.length)
  plaintext.set(packed, 4)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const box = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad(account, slot) },
    key,
    plaintext,
  )
  const joined = new Uint8Array(12 + box.byteLength)
  joined.set(iv)
  joined.set(new Uint8Array(box), 12)
  return { slot, cipher: encoded(joined) }
}
export async function encryptChanges(keys: Keys, profile: Diary, prior?: Diary): Promise<Part[]> {
  const previous = prior ? baselineSections(prior) : []
  const changed: Part[] = []
  for (const [slot, value] of sections(profile).entries()) {
    const before = previous[slot]
    // Schema parsing may reorder object fields after a cold start.
    if (before === value || (before !== undefined && equal(JSON.parse(before), JSON.parse(value))))
      continue
    changed.push(await encode(value, slot, keys))
  }
  return changed
}
export async function decryptCopy(keys: Keys, copy: Copy): Promise<Diary> {
  try {
    if (copy.parts.length !== slotCount) throw fail()
    const chunks: string[] = []
    let size = 0
    for (const { slot, cipher } of copy.parts) {
      if (slot !== chunks.length) throw fail()
      const data = bytes(cipher)
      const payload = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: data.subarray(0, 12), additionalData: aad(keys.account, slot) },
        keys.key,
        data.subarray(12),
      )
      const count = new DataView(payload).getUint32(0)
      if ((size += count) > limit) throw fail()
      const text = unzlibSync(new Uint8Array(payload, 4), { out: new Uint8Array(count) })
      if (count !== text.length) throw fail()
      chunks.push(strFromU8(text))
    }
    return reunite(chunks)
  } catch {
    throw fail()
  }
}
