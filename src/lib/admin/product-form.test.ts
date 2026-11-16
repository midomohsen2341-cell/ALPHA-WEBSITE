import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { collectFieldErrors, parseIntent, resolveStatus, toFieldCode } from './product-form'

describe('parseIntent', () => {
  it('accepts only the two button values', () => {
    expect(parseIntent('draft')).toBe('draft')
    expect(parseIntent('publish')).toBe('publish')
    expect(parseIntent('')).toBeNull()
    expect(parseIntent(null)).toBeNull()
    expect(parseIntent('archive')).toBeNull()
  })
})

describe('resolveStatus', () => {
  it('lets the button override the status select', () => {
    expect(resolveStatus('draft', 'published')).toBe('draft')
    expect(resolveStatus('publish', 'draft')).toBe('published')
  })

  it('defaults a new product to draft', () => {
    expect(resolveStatus(null, '')).toBe('draft')
    expect(resolveStatus(undefined, 'published')).toBe('published')
    expect(resolveStatus(null, 'nonsense')).toBe('draft')
  })
})

describe('toFieldCode', () => {
  it('maps the Zod codes the product schema can produce', () => {
    expect(toFieldCode({ path: ['nameEn'], code: 'invalid_type' })).toBe('required')
    expect(toFieldCode({ path: ['nameEn'], code: 'too_small', origin: 'string' })).toBe('required')
    expect(toFieldCode({ path: ['price'], code: 'too_small', origin: 'number' })).toBe('outOfRange')
    expect(toFieldCode({ path: ['summaryEn'], code: 'too_big', origin: 'string' })).toBe('tooLong')
    expect(toFieldCode({ path: ['discount'], code: 'too_big', origin: 'number' })).toBe('outOfRange')
    expect(toFieldCode({ path: ['slug'], code: 'invalid_format', message: 'slug' })).toBe('slug')
    expect(toFieldCode({ path: ['status'], code: 'invalid_value' })).toBe('invalid')
  })
})

describe('collectFieldErrors', () => {
  it('keeps one message per field and flags a missing category', () => {
    const schema = z.object({
      slug: z.string().trim().min(2).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug'),
      nameEn: z.string().trim().min(2),
      categoryId: z.string().uuid(),
      price: z.coerce.number().min(0),
    })
    const result = schema.safeParse({ slug: 'Bad Slug', nameEn: '', categoryId: '', price: -1 })
    expect(result.success).toBe(false)
    const errors = collectFieldErrors(result.error!.issues)
    expect(errors.slug).toBe('slug')
    expect(errors.nameEn).toBe('required')
    expect(errors.categoryId).toBe('categoryRequired')
    expect(errors.price).toBe('outOfRange')
    expect(Object.keys(errors)).toHaveLength(4)
  })

  it('returns no entries for valid input', () => {
    const schema = z.object({ nameEn: z.string().min(2) })
    const result = schema.safeParse({ nameEn: 'UPS 1500' })
    expect(result.success).toBe(true)
    expect(collectFieldErrors([])).toEqual({})
  })
})
