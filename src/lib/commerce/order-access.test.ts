import { afterEach, describe, expect, it, vi } from 'vitest'
import { createOrderAccessToken, orderAccessParams, verifyOrderAccessToken } from './order-access'

const VALID_SECRET = 'a'.repeat(64)

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('order token secret', () => {
  it('throws in production when the secret is missing', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ORDER_TOKEN_SECRET', '')
    expect(() => createOrderAccessToken('order-1')).toThrow(/ORDER_TOKEN_SECRET/)
  })

  it('throws in production when the secret is shorter than 32 characters', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ORDER_TOKEN_SECRET', 'short-secret')
    expect(() => createOrderAccessToken('order-1')).toThrow(/32/)
  })

  it('refuses the old development placeholder in production', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ORDER_TOKEN_SECRET', 'dev-change-me-32-chars-min-alpha-eg')
    expect(() => createOrderAccessToken('order-1')).toThrow(/ORDER_TOKEN_SECRET|32/)
  })

  it('still signs in development without a secret', () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('ORDER_TOKEN_SECRET', '')
    const { token, exp } = createOrderAccessToken('order-1')
    expect(token.split('.')).toHaveLength(3)
    expect(exp).toBeGreaterThan(Math.floor(Date.now() / 1000))
    expect(verifyOrderAccessToken('order-1', token)).toBe(true)
  })

  it('signs and verifies round trip with a valid secret', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ORDER_TOKEN_SECRET', VALID_SECRET)
    const { token } = createOrderAccessToken('order-42')
    expect(verifyOrderAccessToken('order-42', token)).toBe(true)
    expect(orderAccessParams('order-42')).toMatch(/^t=/)
    expect(verifyOrderAccessToken('order-43', token)).toBe(false)
  })

  it('rejects a token signed with a different secret', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ORDER_TOKEN_SECRET', VALID_SECRET)
    const { token } = createOrderAccessToken('order-7')
    vi.stubEnv('ORDER_TOKEN_SECRET', 'b'.repeat(64))
    expect(verifyOrderAccessToken('order-7', token)).toBe(false)
  })

  it('rejects expired and malformed tokens', () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('ORDER_TOKEN_SECRET', '')
    const { token } = createOrderAccessToken('order-8', -10)
    expect(verifyOrderAccessToken('order-8', token)).toBe(false)
    expect(verifyOrderAccessToken('order-8', 'not-a-token')).toBe(false)
    expect(verifyOrderAccessToken('order-8', null)).toBe(false)
  })
})
