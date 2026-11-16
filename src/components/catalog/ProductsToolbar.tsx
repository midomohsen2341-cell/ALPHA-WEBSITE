'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'

type Props = {
  sort: string
  pageSize: number
  total: number
  from: number
  to: number
}

const SORTS = ['featured', 'new', 'price-asc', 'price-desc', 'name-asc', 'name-desc'] as const
const SIZES = [12, 24, 48] as const

export function ProductsToolbar({ sort, pageSize, total, from, to }: Props) {
  const t = useTranslations('products')
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()

  function update(next: Record<string, string | undefined>) {
    const params = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(next)) {
      if (v === undefined || v === '') params.delete(k)
      else params.set(k, v)
    }
    // reset page when filters/sort/size change (caller decides; pageSize/sort reset)
    if ('pageSize' in next || 'sort' in next) params.delete('page')
    const qs = params.toString()
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  const sortLabel: Record<string, string> = {
    featured: t('sortFeatured'),
    new: t('sortNew'),
    'price-asc': t('sortPriceUp'),
    'price-desc': t('sortPriceDown'),
    'name-asc': t('sortNameUp'),
    'name-desc': t('sortNameDown'),
  }

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-muted/40 p-4">
      <p className="text-sm text-ink-soft">
        {total > 0 ? t('showing', { from, to, total }) : t('noProducts')}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-ink-soft">{t('pageSize')}:</span>
          <select
            className="rounded-full border-0 bg-surface py-1.5 px-3 text-sm font-medium text-ink shadow-sm ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-brand"
            value={pageSize}
            onChange={(e) => update({ pageSize: e.target.value })}
          >
            {SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-ink-soft">{t('sortBy')}:</span>
          <select
            className="rounded-full border-0 bg-surface py-1.5 px-3 text-sm font-medium text-ink shadow-sm ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-brand"
            value={SORTS.includes(sort as (typeof SORTS)[number]) ? sort : 'featured'}
            onChange={(e) => update({ sort: e.target.value })}
          >
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {sortLabel[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  )
}
