import type { LegalFigureKey } from './figures'

/**
 * The five public legal pages: route slug (URL) to database slug and to the
 * `legal.pages.*` message key that holds the curated fallback draft.
 *
 * The `pages` table stores policies under short slugs ("privacy", "returns"),
 * while the public URLs use the longer, unambiguous ones. This map is the only
 * place the two are tied together.
 */
export const LEGAL_ROUTES = [
  'privacy-policy',
  'terms-of-service',
  'shipping-policy',
  'refund-policy',
  'warranty-terms',
] as const

export type LegalRoute = (typeof LEGAL_ROUTES)[number]

export type LegalMessageKey = 'privacy' | 'terms' | 'shipping' | 'refund' | 'warranty'

export type LegalPageDefinition = {
  /** Row slug in `public.pages`. */
  dbSlug: string
  /** Key under the `legal.pages` message namespace. */
  messageKey: LegalMessageKey
}

export const LEGAL_PAGES: Record<LegalRoute, LegalPageDefinition> = {
  'privacy-policy': { dbSlug: 'privacy', messageKey: 'privacy' },
  'terms-of-service': { dbSlug: 'terms', messageKey: 'terms' },
  'shipping-policy': { dbSlug: 'shipping', messageKey: 'shipping' },
  'refund-policy': { dbSlug: 'returns', messageKey: 'refund' },
  'warranty-terms': { dbSlug: 'warranty', messageKey: 'warranty' },
}

/**
 * Which configured figures belong on which page, so the privacy page never
 * advertises delivery terms. A figure with no owner-set value is omitted.
 */
export const LEGAL_FIGURES: Record<LegalRoute, LegalFigureKey[]> = {
  'privacy-policy': [],
  'terms-of-service': [],
  'shipping-policy': ['freeShipping'],
  'refund-policy': ['returnWindow'],
  'warranty-terms': ['warranty'],
}

export function isLegalRoute(value: string): value is LegalRoute {
  return (LEGAL_ROUTES as readonly string[]).includes(value)
}

/** Old `/policies/<slug>` paths kept working through redirects. */
export const LEGACY_POLICY_REDIRECTS: Record<string, LegalRoute> = {
  privacy: 'privacy-policy',
  terms: 'terms-of-service',
  shipping: 'shipping-policy',
  returns: 'refund-policy',
  warranty: 'warranty-terms',
}
