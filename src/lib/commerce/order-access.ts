import 'server-only'

import crypto from 'crypto'

const DEFAULT_TTL_SEC = 60 * 60 * 24 * 30 // 30 days

function secret() {
  return process.env.ORDER_TOKEN_SECRET?.trim() || 'dev-change-me-32-chars-min-alpha-eg'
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
