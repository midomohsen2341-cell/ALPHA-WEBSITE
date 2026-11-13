import { CategoryIcon } from '@/components/brand/CategoryIcon'
import type { Category } from '@/lib/catalog'
import { cx } from '@/lib/cx'

/**
 * Neutral, original artwork standing in for a product photo: a tinted panel
 * with the category icon. Replace with real photography later.
 */
export function ProductMedia({ category, className }: { category: Category; className?: string }) {
  const [from, to] = category.accent

  return (
    <div
      className={cx(
        'relative isolate flex aspect-[4/3] items-center justify-center overflow-hidden rounded-tile',
        className,
      )}
      style={{ background: `linear-gradient(145deg, ${from}0F, ${to}2E)` }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-70"
        style={{
          backgroundImage: 'radial-gradient(circle at 28% 18%, rgba(255,255,255,0.95), transparent 55%)',
        }}
      />
      <div
        aria-hidden="true"
        className="absolute -bottom-14 -end-12 size-36 rounded-full border border-white/50"
      />
      <div aria-hidden="true" className="absolute -top-16 -start-10 size-32 rounded-full bg-white/25" />
      <span
        className="relative grid size-16 place-items-center rounded-2xl bg-white/85 shadow-card backdrop-blur"
        style={{ color: from }}
      >
        <CategoryIcon slug={category.slug} className="size-8" />
      </span>
    </div>
  )
}
