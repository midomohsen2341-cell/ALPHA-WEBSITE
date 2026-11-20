import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  adminHost,
  adminSurfaceAllowed,
  appSurface,
  isAdminPath,
  requestHost,
} from '@/lib/admin/surface'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('isAdminPath', () => {
  it('matches admin pages in every locale', () => {
    for (const path of ['/admin', '/admin/orders', '/en/admin', '/ar/admin/staff', '/EN/Admin']) {
      expect(isAdminPath(path)).toBe(true)
    }
  })

  it('matches the admin API', () => {
    expect(isAdminPath('/api/admin')).toBe(true)
    expect(isAdminPath('/api/admin/export/products')).toBe(true)
  })

  it('does not match storefront or lookalike paths', () => {
    for (const path of ['/', '/en', '/en/products', '/en/administrator', '/api/orders/1', '/adminx']) {
      expect(isAdminPath(path)).toBe(false)
    }
  })
})

describe('appSurface', () => {
  it('defaults to the public storefront', () => {
    vi.stubEnv('APP_SURFACE', '')
    expect(appSurface()).toBe('public')
    vi.stubEnv('APP_SURFACE', 'storefront')
    expect(appSurface()).toBe('public')
  })

  it('accepts admin, case and whitespace insensitive', () => {
    vi.stubEnv('APP_SURFACE', '  Admin ')
    expect(appSurface()).toBe('admin')
  })
})

describe('adminHost', () => {
  it('is null when unset', () => {
    vi.stubEnv('ADMIN_HOST', '')
    expect(adminHost()).toBeNull()
  })

  it('drops protocol, path and port', () => {
    vi.stubEnv('ADMIN_HOST', 'https://Admin.Example.com:8443/dashboard')
    expect(adminHost()).toBe('admin.example.com')
  })
})

describe('requestHost', () => {
  it('strips the port and lowercases', () => {
    expect(requestHost('Admin.Example.com:4887')).toBe('admin.example.com')
    expect(requestHost(null)).toBeNull()
  })
})

describe('adminSurfaceAllowed', () => {
  it('is false on the public deployment whatever the host', () => {
    vi.stubEnv('APP_SURFACE', '')
    vi.stubEnv('ADMIN_HOST', '')
    expect(adminSurfaceAllowed('localhost:4887')).toBe(false)
    expect(adminSurfaceAllowed('admin.example.com')).toBe(false)
  })

  it('is true on the admin deployment', () => {
    vi.stubEnv('APP_SURFACE', 'admin')
    vi.stubEnv('ADMIN_HOST', '')
    expect(adminSurfaceAllowed('localhost:4887')).toBe(true)
  })

  it('pins to ADMIN_HOST when it is set', () => {
    vi.stubEnv('APP_SURFACE', 'admin')
    vi.stubEnv('ADMIN_HOST', 'admin.example.com')
    expect(adminSurfaceAllowed('admin.example.com:443')).toBe(true)
    expect(adminSurfaceAllowed('www.example.com')).toBe(false)
    expect(adminSurfaceAllowed(null)).toBe(false)
  })
})
