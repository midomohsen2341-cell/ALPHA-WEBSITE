/**
 * Download counter rules (pure, unit-tested).
 *
 * A download is counted at most once per visitor per file inside the dedupe
 * window. A quick refresh, a double click, or the browser prefetching a link
 * therefore cannot inflate the count. The window is deliberately short: a real
 * repeat download hours later still counts.
 */
export const DOWNLOAD_DEDUPE_WINDOW_MS = 60_000

/** Attempts kept per key before they age out. */
const MAX_REMEMBERED = 8

/** Rate-limit key shared by the counting path and the server-side limiter. */
export function downloadDedupeKey(ipHash: string, fileId: string): string {
  return `download:${ipHash || 'unknown'}:${fileId}`
}

function recent(attempts: number[], now: number, windowMs: number): number[] {
  // A timestamp in the future is treated as "just counted" rather than ignored.
  return attempts.filter((at) => now - at < windowMs).slice(-MAX_REMEMBERED)
}

/** True when this attempt is the first for the key inside the window. */
export function shouldCountDownload(
  attempts: number[],
  now: number,
  windowMs: number = DOWNLOAD_DEDUPE_WINDOW_MS,
): boolean {
  return recent(attempts, now, windowMs).length === 0
}

/** Recorded attempt list after a counted download (bounded, pruned). */
export function rememberAttempt(
  attempts: number[],
  now: number,
  windowMs: number = DOWNLOAD_DEDUPE_WINDOW_MS,
): number[] {
  return [...recent(attempts, now, windowMs), now].slice(-MAX_REMEMBERED)
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Downloads are addressed by row id; anything else is rejected before a query. */
export function isDownloadId(value: string | undefined | null): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}
