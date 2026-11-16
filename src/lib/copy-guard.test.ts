import { describe, expect, it } from 'vitest'
import ar from '../../messages/ar.json'
import en from '../../messages/en.json'
import {
  CLAIM_ALLOW_LIST,
  findForbiddenClaims,
  flattenMessages,
  FORBIDDEN_CLAIM_PATTERNS,
} from '@/lib/copy-guard'

/** Formats a hit as file:key so a failure is actionable. */
const describeHits = (locale: string, hits: ReturnType<typeof findForbiddenClaims>) =>
  `${locale}: ${hits.map((hit) => `${hit.key} [${hit.id}] "${hit.match}" in "${hit.value.slice(0, 90)}"`).join(' | ')}`

describe('storefront copy', () => {
  it('has no unverifiable authorization, partnership or certification claim (en)', () => {
    const hits = findForbiddenClaims(en)
    expect(hits, describeHits('en', hits)).toEqual([])
  })

  it('has no unverifiable authorization, partnership or certification claim (ar)', () => {
    const hits = findForbiddenClaims(ar)
    expect(hits, describeHits('ar', hits)).toEqual([])
  })

  it('keeps the en and ar key trees identical', () => {
    const keys = (messages: unknown) => flattenMessages(messages).map(([key]) => key).sort()
    expect(keys(ar)).toEqual(keys(en))
  })
})

describe('guard behaviour', () => {
  it('catches a planted claim in a storefront key', () => {
    const hits = findForbiddenClaims({ about: { note: 'We are an authorized distributor and certified partner.' } })
    expect(hits.length).toBeGreaterThan(0)
    expect(new Set(hits.map((hit) => hit.id))).toEqual(new Set(['authorization', 'distributor', 'certified', 'partner']))
  })

  it('catches Arabic claims', () => {
    const hits = findForbiddenClaims({ about: { note: 'نحن وكيل رسمي وشريك معتمد وموزع أصلي مضمون.' } })
    expect(hits.length).toBeGreaterThan(0)
  })

  it('allows the warranty exclusion "unauthorised repair" in a legal key', () => {
    const hits = findForbiddenClaims({
      legal: { pages: { warranty: { body: 'Damage from unauthorised repair is excluded.' } } },
    })
    expect(hits).toEqual([])
  })

  it('allows the Arabic warranty exclusion', () => {
    const hits = findForbiddenClaims({
      legal: { pages: { warranty: { body: 'الإصلاح أو التعديل غير المعتمد غير مشمول.' } } },
    })
    expect(hits).toEqual([])
  })

  it('allows "approved review" moderation wording but not a claim in the same namespace', () => {
    const allowed = findForbiddenClaims({
      products: { detail: { reviews: { basedOn: '3 تقييمات معتمدة' } } },
    })
    expect(allowed).toEqual([])

    const blocked = findForbiddenClaims({
      products: { detail: { reviews: { basedOn: 'موزع معتمد' } } },
    })
    expect(blocked.map((hit) => hit.id)).toContain('ar-distributor')
  })

  it('still flags a banned phrase inside a legal key when it is not the exclusion', () => {
    const hits = findForbiddenClaims({
      legal: { pages: { warranty: { body: 'We are the official authorized service partner.' } } },
    })
    expect(hits.length).toBeGreaterThan(0)
  })

  it('exposes the rules in one place so they are easy to extend', () => {
    expect(FORBIDDEN_CLAIM_PATTERNS.length).toBeGreaterThan(10)
    expect(CLAIM_ALLOW_LIST.every((rule) => rule.why.length > 10)).toBe(true)
  })
})
