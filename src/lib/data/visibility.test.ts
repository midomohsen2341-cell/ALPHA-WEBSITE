import { describe, expect, it } from 'vitest'
import sitemap from '@/app/sitemap'
import { products } from '@/data/products'
import { hasProductPhotos, isProductVisible } from '@/lib/data/catalog'
import { PRODUCT_PLACEHOLDER } from '@/lib/images'

const HIDDEN = ['wifi-dome-camera-4mp', 'rfid-door-access-kit', 'two-way-radio-8ch', 'electric-lock-magnetic']

const noFiles = () => []
const withFiles = (files: string[]) => (slug: string) => (slug === 'demo' ? files : [])

describe('hasProductPhotos', () => {
  it('rejects an empty array', () => {
    expect(hasProductPhotos({ slug: 'demo', images: [] }, noFiles)).toBe(false)
  })

  it('rejects a placeholder-only row', () => {
    expect(hasProductPhotos({ slug: 'demo', images: [PRODUCT_PLACEHOLDER] }, noFiles)).toBe(false)
    // the on-disk form of the same placeholder must not slip through either
    expect(hasProductPhotos({ slug: 'demo', images: ['/public/products/placeholder/placeholder.svg'] }, noFiles)).toBe(false)
  })

  it('rejects a missing images field', () => {
    expect(hasProductPhotos({ slug: 'demo' }, noFiles)).toBe(false)
  })

  it('accepts one real photo confirmed by the image scan', () => {
    expect(hasProductPhotos({ slug: 'demo', images: ['/public/products/ip-bullet-camera-8mp/1.webp'] }, noFiles)).toBe(
      true,
    )
  })

  it('accepts a mix of placeholder and real photo', () => {
    expect(
      hasProductPhotos({ slug: 'demo', images: [PRODUCT_PLACEHOLDER, '/public/products/gigabit-switch-24-port/1.jpg'] }, noFiles),
    ).toBe(true)
  })

  it('accepts a relative path that resolves to a scanned file', () => {
    expect(hasProductPhotos({ slug: 'demo', images: ['products/ups-1500va/1.jpg'] }, noFiles)).toBe(true)
  })

  it('accepts a published row whose photos exist on disk but are not in the array', () => {
    // The owner integrated photos before the row was updated: the placeholder is
    // still stored, but the scan found files for the slug.
    expect(
      hasProductPhotos({ slug: 'demo', images: [PRODUCT_PLACEHOLDER] }, withFiles(['/products/demo/1.jpg'])),
    ).toBe(true)
  })

  it('ignores a stored path that has no file behind it', () => {
    expect(hasProductPhotos({ slug: 'demo', images: ['/public/products/demo/9.jpg'] }, noFiles)).toBe(false)
  })
})

describe('isProductVisible', () => {
  const photo = ['/public/products/ip-bullet-camera-8mp/1.webp']

  it('hides a draft even when it has a real photo', () => {
    expect(
      isProductVisible({ slug: 'wifi-dome-camera-4mp', images: photo }, { draftSlugs: new Set(['wifi-dome-camera-4mp']) }),
    ).toBe(false)
  })

  it('shows a published row with a real photo', () => {
    expect(isProductVisible({ slug: 'ip-bullet-camera-8mp', images: photo }, { draftSlugs: new Set() })).toBe(true)
  })

  it('hides a published row that only has the placeholder', () => {
    expect(
      isProductVisible({ slug: 'thermal-receipt-printer-80mm', images: [PRODUCT_PLACEHOLDER] }, { draftSlugs: new Set(), filesForSlug: noFiles }),
    ).toBe(false)
  })

  it('hides the four real draft slugs from the bundled catalogue', () => {
    for (const slug of HIDDEN) {
      expect(isProductVisible({ slug, images: photo })).toBe(false)
    }
  })
})

describe('surfaces built from the bundled catalogue', () => {
  it('never exports a draft product', () => {
    for (const slug of HIDDEN) {
      expect(products.some((product) => product.slug === slug)).toBe(false)
    }
  })

  it('keeps hidden products out of the sitemap', async () => {
    const urls = (await sitemap()).map((entry) => entry.url)
    expect(urls.length).toBeGreaterThan(0)
    for (const slug of HIDDEN) {
      expect(urls.some((url) => url.endsWith(`/products/${slug}`))).toBe(false)
    }
  })

  it('only advertises products with a real photo', async () => {
    const urls = (await sitemap()).map((entry) => entry.url)
    const advertised = products.filter((product) => urls.some((url) => url.endsWith(`/products/${product.slug}`)))
    expect(advertised.length).toBeGreaterThan(0)
    for (const product of advertised) expect(hasProductPhotos(product)).toBe(true)
  })
})
