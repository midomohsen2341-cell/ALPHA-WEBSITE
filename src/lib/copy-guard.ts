/**
 * Copy guard: no unverifiable authorization / partnership / certification claims.
 *
 * The storefront must not tell customers that Alpha Solutions is an "authorized",
 * "official", "certified" or "accredited" dealer/distributor of anything, or that
 * a brand is a "partner", unless the owner supplies proof. This module keeps the
 * banned vocabulary in one place so the list is easy to extend, and the unit test
 * (src/lib/copy-guard.test.ts) fails if any message string matches.
 *
 * Legal wording that happens to use the same root ("unauthorised repair" as a
 * warranty exclusion, or "approved review" in the reviews count) is allow-listed
 * per key below — those are statements about the customer or about moderation,
 * not claims about what the business is.
 */

export type ClaimPattern = {
  /** Short id used in test failure messages. */
  id: string
  /** Matched anywhere in a message value. */
  pattern: RegExp
  /** Why the phrase is a claim we cannot back. */
  why: string
}

export const FORBIDDEN_CLAIM_PATTERNS: readonly ClaimPattern[] = [
  { id: 'authorization', pattern: /\bauthori[sz]ed?\b/i, why: 'implies an authorization we have not proven' },
  { id: 'official', pattern: /\bofficial\b/i, why: 'implies official status' },
  { id: 'certified', pattern: /\bcertified\b/i, why: 'implies a certification' },
  { id: 'accredited', pattern: /\baccredited\b/i, why: 'implies accreditation' },
  { id: 'distributor', pattern: /\bdistributors?\b/i, why: 'implies an official distribution agreement' },
  { id: 'partner', pattern: /\bpartners?(hip)?s?\b/i, why: 'implies a partnership' },
  { id: 'genuine', pattern: /\bgenuine\b/i, why: 'implies an authenticity guarantee' },
  { id: 'original-guarantee', pattern: /original\s+guarantee|guaranteed\s+original/i, why: 'implies an authenticity guarantee' },
  // Arabic
  { id: 'ar-authorized', pattern: /معتمد(ة|ين)?/, why: 'implies authorization' },
  { id: 'ar-agent', pattern: /وكلاء|وكيل/, why: 'implies being an agent' },
  { id: 'ar-official', pattern: /رسمي(ة|اً|ا)?/, why: 'implies official status' },
  { id: 'ar-partner', pattern: /شريك|شركاء/, why: 'implies a partnership' },
  { id: 'ar-distributor', pattern: /موزع(ين)?/, why: 'implies an official distribution agreement' },
  { id: 'ar-authentic', pattern: /أصلي\s*مضمون|ضمان\s*أصلي/, why: 'implies an authenticity guarantee' },
] as const

export type AllowRule = {
  /** Message key (dotted path) this exception applies to. */
  key: RegExp
  /** The matching text that is legitimate in that key. */
  match: RegExp
  why: string
}

export const CLAIM_ALLOW_LIST: readonly AllowRule[] = [
  {
    key: /^legal\./,
    match: /unauthori[sz]ed repair/i,
    why: 'warranty exclusion: "unauthorised repair" describes what is not covered',
  },
  {
    key: /^legal\./,
    match: /غير المعتمد|غير معتمد/,
    why: 'Arabic warranty exclusion: "unauthorised repair"',
  },
  {
    key: /\.reviews\.|^reviews\./,
    match: /تقييم(ات)?\s*(واحد\s*)?معتمد/,
    why: 'review moderation wording: "approved review" count, not a claim about the business',
  },
  {
    key: /^admin\./,
    match: /غير معتمد|المعتمدة/,
    why: 'admin help text about approved values, never shown on the storefront',
  },
  {
    key: /paymentStatuses\./,
    match: /^authori[sz]ed$/i,
    why: 'payment state label ("authorized"), not a dealership claim',
  },
] as const

export type ClaimHit = { key: string; value: string; id: string; match: string }

/** Flattens a messages object into dotted key / string value pairs. */
export function flattenMessages(value: unknown, prefix = ''): Array<[string, string]> {
  if (typeof value === 'string') return [[prefix, value]]
  if (!value || typeof value !== 'object') return []
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flattenMessages(child, prefix ? `${prefix}.${key}` : key),
  )
}

/**
 * An exception has to match the whole value (the allowed phrase, not just the
 * banned root), so the same key cannot smuggle in a claim: "موزع معتمد" is not
 * covered by the "approved review" exception even inside the reviews key.
 */
function isAllowed(key: string, value: string, allowList: readonly AllowRule[]): boolean {
  return allowList.some((rule) => rule.key.test(key) && rule.match.test(value))
}

/** Every unverifiable claim in a messages object (empty array = clean). */
export function findForbiddenClaims(
  messages: unknown,
  options: { patterns?: readonly ClaimPattern[]; allowList?: readonly AllowRule[] } = {},
): ClaimHit[] {
  const patterns = options.patterns ?? FORBIDDEN_CLAIM_PATTERNS
  const allowList = options.allowList ?? CLAIM_ALLOW_LIST
  const hits: ClaimHit[] = []

  for (const [key, value] of flattenMessages(messages)) {
    for (const rule of patterns) {
      const match = rule.pattern.exec(value)
      if (!match) continue
      if (isAllowed(key, value, allowList)) continue
      hits.push({ key, value, id: rule.id, match: match[0] })
    }
  }

  return hits
}
