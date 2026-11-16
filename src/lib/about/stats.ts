import type { LocalizedText } from '@/lib/catalog'

/**
 * About-page statistics.
 *
 * The seed numbers in `src/data/stats.json` are illustrative, not measured, so
 * they are never published. The stats section renders only when the owner has
 * saved real numbers in `public.settings` under the key `about_stats`:
 *
 *   { "stats": [ { "key": "installations", "value": 850, "suffix": "+",
 *                  "label": { "en": "Systems installed", "ar": "نظام تم تركيبه" } } ] }
 *
 * A bare array is accepted too. Any entry without a positive numeric value and
 * a localized label is dropped; when nothing survives, the section is hidden.
 */
export type AboutStat = {
  key: string
  value: number
  suffix: string
  label: LocalizedText
}

function localizedLabel(raw: unknown): LocalizedText | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const en = typeof record.en === 'string' ? record.en.trim() : ''
  const ar = typeof record.ar === 'string' ? record.ar.trim() : ''
  if (!en && !ar) return null
  return { en: en || ar, ar: ar || en }
}

function positiveValue(raw: unknown): number | null {
  if (typeof raw === 'boolean' || raw == null) return null
  const value = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(value) || value <= 0) return null
  return value
}

/** Configured stats, or an empty array when the owner has not set any. */
export function resolveConfiguredStats(raw: unknown): AboutStat[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).stats)
      ? ((raw as Record<string, unknown>).stats as unknown[])
      : []

  const stats: AboutStat[] = []
  for (const entry of list) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const record = entry as Record<string, unknown>
    const value = positiveValue(record.value)
    const label = localizedLabel(record.label)
    if (value === null || !label) continue
    const key = typeof record.key === 'string' && record.key.trim() ? record.key.trim() : `stat-${stats.length + 1}`
    const suffix = typeof record.suffix === 'string' ? record.suffix.trim().slice(0, 4) : ''
    stats.push({ key, value, suffix, label })
  }
  return stats
}

/** True when the stats section should render at all. */
export function hasConfiguredStats(raw: unknown): boolean {
  return resolveConfiguredStats(raw).length > 0
}
