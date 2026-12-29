import type { BrowserContext, Page } from '@playwright/test'
export const quiet: boolean
export function quietMedia(
  context: BrowserContext | Page,
  options?: { silentMixer?: boolean },
): Promise<void>
