import type { DatabaseSync } from 'node:sqlite'
export type LocalRequest = { path: string; method: string; body?: unknown; authorization?: string }
export function liveService(
  baseURL: string,
  inspect?: (req: LocalRequest, status: number) => void | Promise<void>,
  options?: {
    env?: Record<string, string>
    coach?: unknown
    pronunciation?: unknown
    speech?: unknown
    missingVoice?: (path: string) => boolean
  },
): Promise<{
  url: string
  db: DatabaseSync
  close: () => Promise<void>
  service: { summary: () => unknown; capabilities: string }
}>
