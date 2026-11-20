import { afterEach, describe, expect, it, vi } from 'vitest'
import robots from '@/app/robots'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('robots', () => {
  it('disallows the whole backoffice and advertises no sitemap', () => {
    vi.stubEnv('APP_SURFACE', 'admin')
    const output = robots()
    expect(output).toEqual({ rules: [{ userAgent: '*', disallow: '/' }] })
    expect(output.sitemap).toBeUndefined()
    expect(output.host).toBeUndefined()
  })

  it('keeps the storefront rules untouched when the surface is unset', () => {
    vi.stubEnv('APP_SURFACE', '')
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://alpha-eg.com')
    const output = robots()
    const rule = Array.isArray(output.rules) ? output.rules[0] : output.rules
    expect(rule?.allow).toBe('/')
    expect(rule?.disallow).toContain('/*/admin')
    expect(output.sitemap).toBe('https://alpha-eg.com/sitemap.xml')
  })
})
