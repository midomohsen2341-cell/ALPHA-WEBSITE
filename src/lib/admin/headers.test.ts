import { describe, expect, it } from 'vitest'
import { adminSurfaceHeaders } from '@/lib/admin/headers'

describe('adminSurfaceHeaders', () => {
  it('marks every admin-surface response noindex', () => {
    expect(adminSurfaceHeaders('/en/products')).toEqual({ 'x-robots-tag': 'noindex, nofollow' })
    expect(adminSurfaceHeaders('/')).toEqual({ 'x-robots-tag': 'noindex, nofollow' })
  })

  it('adds no-store on admin pages and the admin API', () => {
    for (const path of ['/admin', '/en/admin/orders', '/ar/admin', '/api/admin', '/api/admin/export/orders']) {
      expect(adminSurfaceHeaders(path)).toEqual({
        'x-robots-tag': 'noindex, nofollow',
        'cache-control': 'no-store',
      })
    }
  })

  it('does not cache the storefront product page', () => {
    expect(adminSurfaceHeaders('/en/products/abc')).not.toHaveProperty('cache-control')
  })
})
