import 'server-only'

import crypto from 'crypto'

const DEFAULT_TTL_SEC = 60 * 60 * 24 * 30 // 30 days
const MIN_SECRET_LENGTH = 32
/** Local-only placeholder. Never accepted outside development and test. */
const DEV_FALLBACK_SECRET = 'dev-change-me-32-chars-min-alpha-eg'

function developmentLike(): boolean {
  return process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test'
}

/**
 * Resolved lazily on every call, so a missing secret cannot fail `next build`
 * (nothing signs a token while building) but does fail the first request that
 * needs an order or invoice link. Production never falls back to the shared
 * placeholder: that is what made the links guessable.
 */
function secret(): string {
  const configured = process.env.ORDER_TOKEN_SECRET?.trim()
  const usable =
    Boolean(configured) &&
    configured!.length >= MIN_SECRET_LENGTH &&
    !configured!.toLowerCase().includes('dev-change-me')
  if (usable) return configured as string
  if (developmentLike()) return DEV_FALLBACK_SECRET
  throw new Error(
    'ORDER_TOKEN_SECRET is missing, shorter than 32 characters, or still the development placeholder. ' +
      'Set a strong random secret (openssl rand -hex 32) in the host environment before serving order and invoice links.',
  )
}

function sign(payload: string) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url')
}

export function createOrderAccessToken(orderId: string, ttlSec = DEFAULT_TTL_SEC) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec
  const payload = `${orderId}.${exp}`
  return { token: `${payload}.${sign(payload)}`, exp }
}

export function verifyOrderAccessToken(orderId: string, token: string | null | undefined): boolean {
  if (!token) return false
  const parts = token.split('.')
  if (parts.length !== 3) return false
  const [id, expStr, sig] = parts
  if (id !== orderId) return false
  const exp = Number(expStr)
  if (!Number.isFinite(exp) || Math.floor(Date.now() / 1000) > exp) return false
  const payload = `${id}.${expStr}`
  const expected = sign(payload)
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  } catch {
    return false
  }
}

export function orderAccessParams(orderId: string) {
  const { token } = createOrderAccessToken(orderId)
  return `t=${encodeURIComponent(token)}`
}
