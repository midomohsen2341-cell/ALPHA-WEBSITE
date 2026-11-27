import { describe, expect, it } from 'vitest'
import { adminHome, parseTotpCode, safeAdminNext } from './mfa'

describe('safeAdminNext', () => {
  it('accepts dashboard paths, with and without a query', () => {
    expect(safeAdminNext('/en/admin/orders', 'en')).toBe('/en/admin/orders')
    expect(safeAdminNext('/ar/admin/orders?status=paid', 'ar')).toBe('/ar/admin/orders?status=paid')
    expect(safeAdminNext('/en/admin', 'en')).toBe('/en/admin')
  })

  it('falls back to the locale dashboard for everything else', () => {
    const fallback = '/en/admin'
    expect(safeAdminNext(undefined, 'en')).toBe(fallback)
    expect(safeAdminNext('', 'en')).toBe(fallback)
    expect(safeAdminNext(null, 'en')).toBe(fallback)
    expect(safeAdminNext(42, 'en')).toBe(fallback)
    expect(safeAdminNext('orders', 'en')).toBe(fallback)
    expect(safeAdminNext('/orders', 'en')).toBe(fallback)
    expect(safeAdminNext('/admin', 'en')).toBe(fallback)
  })

  it('refuses absolute, protocol-relative and backslash targets', () => {
    for (const value of [
      'https://evil.example/en/admin',
      '//evil.example/en/admin',
      '/\\evil.example/en/admin',
      '/en/admin\\..\\..\\evil',
      'javascript:alert(1)',
      ' /en/admin',
      '/en/admin\n',
    ]) {
      expect(safeAdminNext(value, 'en')).toBe('/en/admin')
    }
  })

  it('validates the normalised path, not the raw string', () => {
    expect(safeAdminNext('/en/admin/../admin/orders', 'en')).toBe('/en/admin/orders')
    // Percent-encoded traversal collapses out of the dashboard and is refused.
    expect(safeAdminNext('/en/admin/%2e%2e/%2e%2e/etc/passwd', 'en')).toBe('/en/admin')
    expect(safeAdminNext('/en/admin/%2e%2e/%2e%2e/%2e%2e/etc/passwd', 'en')).toBe('/en/admin')
  })

  it('refuses to bounce back into the MFA screens', () => {
    expect(safeAdminNext('/en/admin/mfa/enroll', 'en')).toBe('/en/admin')
    expect(safeAdminNext('/en/admin/mfa/verify?next=%2Fen%2Fadmin', 'en')).toBe('/en/admin')
  })

  it('only accepts the locales the app serves', () => {
    expect(safeAdminNext('/fr/admin', 'en')).toBe('/en/admin')
    expect(safeAdminNext('/EN/admin', 'en')).toBe('/en/admin')
  })

  it('uses the caller locale for the fallback', () => {
    expect(safeAdminNext('nope', 'ar')).toBe('/ar/admin')
    expect(adminHome('ar')).toBe('/ar/admin')
    expect(adminHome('en')).toBe('/en/admin')
  })
})

describe('parseTotpCode', () => {
  it('accepts six digits, with the separators apps display', () => {
    expect(parseTotpCode('123456')).toBe('123456')
    expect(parseTotpCode('123 456')).toBe('123456')
    expect(parseTotpCode('123-456')).toBe('123456')
  })

  it('rejects anything else before a network call', () => {
    for (const value of ['12345', '1234567', 'abcdef', '12 34', '', null, undefined, 123456, '12345a']) {
      expect(parseTotpCode(value)).toBeNull()
    }
  })
})
