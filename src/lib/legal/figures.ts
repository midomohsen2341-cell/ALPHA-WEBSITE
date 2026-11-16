/**
 * Figures used in legal copy.
 *
 * The owner controls these through `public.settings` rows; this module never
 * invents a number. When a value is absent the page keeps generic wording
 * ("the period stated on the product page or confirmed by our team") instead of
 * asserting a figure.
 *
 * Settings keys read (all optional):
 *   settings.commerce.freeShippingThreshold   number, EGP
 *   settings.legal.returnWindowDays           number, days
 *   settings.legal.warrantyMonths             number, months
 *
 * Snake-case aliases are accepted as well, so the owner is not blocked by
 * naming: `free_shipping_threshold`, `return_window_days`, `warranty_months`.
 */
export type LegalFigures = {
  freeShippingThreshold: number | null
  returnWindowDays: number | null
  warrantyMonths: number | null
}

export type LegalFigureKey = 'freeShipping' | 'returnWindow' | 'warranty'

export type LegalFigureItem = { key: LegalFigureKey; value: number }

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

/** Finite, positive number from a number or numeric string; otherwise null. */
export function positiveNumberOrNull(value: unknown): number | null {
  if (typeof value === 'boolean' || value == null) return null
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return null
  return parsed
}

function pick(row: Record<string, unknown> | null, ...keys: string[]): unknown {
  if (!row) return undefined
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null) return row[key]
  }
  return undefined
}

export function resolveLegalFigures(input: { commerce?: unknown; legal?: unknown }): LegalFigures {
  const commerce = record(input.commerce)
  const legal = record(input.legal)

  return {
    freeShippingThreshold: positiveNumberOrNull(
      pick(commerce, 'freeShippingThreshold', 'free_shipping_threshold') ??
        pick(legal, 'freeShippingThreshold', 'free_shipping_threshold'),
    ),
    returnWindowDays: positiveNumberOrNull(pick(legal, 'returnWindowDays', 'return_window_days')),
    warrantyMonths: positiveNumberOrNull(pick(legal, 'warrantyMonths', 'warranty_months')),
  }
}

/**
 * The configured figures only, in display order. Empty when the owner has set
 * nothing, in which case the page shows no figures card at all.
 */
export function legalFigureItems(figures: LegalFigures): LegalFigureItem[] {
  const items: LegalFigureItem[] = []
  if (figures.freeShippingThreshold !== null) {
    items.push({ key: 'freeShipping', value: figures.freeShippingThreshold })
  }
  if (figures.returnWindowDays !== null) {
    items.push({ key: 'returnWindow', value: figures.returnWindowDays })
  }
  if (figures.warrantyMonths !== null) {
    items.push({ key: 'warranty', value: figures.warrantyMonths })
  }
  return items
}

/** Latin digits with grouping, for both locales. */
export function formatFigure(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)
}
