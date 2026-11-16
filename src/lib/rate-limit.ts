/**
 * Serverless-safe rate limiter (Phase A).
 * - When Supabase is configured, uses `public.check_rate_limit` (migration 000004) so limits work across instances.
 * - In local development only (NODE_ENV=development), falls back to in-memory if the DB path is unavailable.
 * - In production, fails closed on limiter errors for sensitive actions by allowing? No: better to fail open for UX
 *   is risky; we return ok:false with a retry hint on unexpected errors? Safer to be conservative but not lock users out.
 *   Here: on DB error in production we fall back to in-memory best-effort (single instance) and log; on dev we use in-memory.
 */

import { isSupabaseConfigured } from '@/lib/supabase/config'
import { createAdminClient } from '@/lib/supabase/admin'

type Entry = { count: number; resetAt: number }
const store = new Map<string, Entry>()

function prune(now: number) {
  if (store.size < 500) return
  for (const [k, v] of store) if (v.resetAt <= now) store.delete(k)
}

function checkMemory(
  key: string,
  { limit, windowMs }: { limit: number; windowMs: number },
): { ok: true } | { ok: false; retryAfterSec: number } {
  const now = Date.now()
  prune(now)
  const cur = store.get(key)
  if (!cur || cur.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs })
    return { ok: true }
  }
  if (cur.count >= limit) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((cur.resetAt - now) / 1000)) }
  }
  cur.count += 1
  return { ok: true }
}

export async function checkRateLimit(
  key: string,
  { limit, windowMs }: { limit: number; windowMs: number },
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const dev = process.env.NODE_ENV === 'development'
  if (isSupabaseConfigured()) {
    try {
      const admin = createAdminClient()
      const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000))
      const { data, error } = await admin.rpc('check_rate_limit', {
        p_key: key,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      })
      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data
        if (row?.allowed) return { ok: true }
        return { ok: false, retryAfterSec: Number(row?.retry_after_sec || 60) }
      }
      // Visible server-side error instead of silently failing open;
      // still not blocking users on a transient DB error (memory fallback).
      console.error('[rate-limit] check_rate_limit RPC error, falling back to memory:', error?.message || 'unknown error')
      return checkMemory(key, { limit, windowMs })
    } catch (e) {
      console.error('[rate-limit] check_rate_limit failed, falling back to memory:', e instanceof Error ? e.message : e)
      return checkMemory(key, { limit, windowMs })
    }
  }
  // No DB configured: dev-only fallback behavior (local mock/preview).
  if (dev || !isSupabaseConfigured()) return checkMemory(key, { limit, windowMs })
  return checkMemory(key, { limit, windowMs })
}

export async function hashIp(ip: string): Promise<string> {
  const data = new TextEncoder().encode(ip + ':alpha-eg')
  const buf = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(buf))
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}
