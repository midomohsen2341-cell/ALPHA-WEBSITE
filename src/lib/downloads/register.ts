import { headers } from 'next/headers'
import { checkRateLimit, hashIp } from '@/lib/rate-limit'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  DOWNLOAD_DEDUPE_WINDOW_MS,
  downloadDedupeKey,
  rememberAttempt,
  shouldCountDownload,
} from './counter'

/**
 * Server-side download counting.
 *
 * The browser never sends a count. One request per counted download reaches
 * `public.increment_download_count(uuid)` (see the proposed migration
 * 20260501000008_download_counters.sql), which only ever adds one. Until that
 * migration is applied the RPC is missing, the increment is skipped, and the
 * download still works — the UI simply shows no number.
 */
export type DownloadRegistration = {
  counted: boolean
  reason: 'counted' | 'deduped' | 'rate_limited' | 'unavailable' | 'failed'
}

/** Per-instance dedupe. The shared `check_rate_limit` RPC is the durable gate. */
const recentAttempts = new Map<string, number[]>()

async function visitorHash(): Promise<string> {
  try {
    const h = await headers()
    const forwarded = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || ''
    return forwarded ? await hashIp(forwarded) : ''
  } catch {
    return ''
  }
}

export async function registerDownload(fileId: string): Promise<DownloadRegistration> {
  const key = downloadDedupeKey(await visitorHash(), fileId)
  const now = Date.now()

  if (!shouldCountDownload(recentAttempts.get(key) ?? [], now)) {
    return { counted: false, reason: 'deduped' }
  }

  // Shared, cross-instance limit: one count per visitor per file per window.
  const gate = await checkRateLimit(key, { limit: 1, windowMs: DOWNLOAD_DEDUPE_WINDOW_MS })
  if (!gate.ok) {
    recentAttempts.set(key, rememberAttempt(recentAttempts.get(key) ?? [], now))
    return { counted: false, reason: 'rate_limited' }
  }

  recentAttempts.set(key, rememberAttempt(recentAttempts.get(key) ?? [], now))

  if (!isSupabaseConfigured()) return { counted: false, reason: 'unavailable' }

  try {
    const admin = createAdminClient()
    const { error } = await admin.rpc('increment_download_count', { p_download_id: fileId })
    if (error) {
      // Missing column/RPC (migration not applied yet) is expected, not an error
      // for the visitor: no number is displayed, so nothing is ever faked.
      console.info('[downloads] count skipped:', error.message)
      return { counted: false, reason: 'unavailable' }
    }
    return { counted: true, reason: 'counted' }
  } catch (error) {
    console.info(
      '[downloads] count skipped:',
      error instanceof Error ? error.message : 'unexpected error',
    )
    return { counted: false, reason: 'failed' }
  }
}
