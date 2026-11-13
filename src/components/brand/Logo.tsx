import Image from 'next/image'
import { Link } from '@/i18n/navigation'
import { pick } from '@/lib/catalog'
import { cx } from '@/lib/cx'
import { site } from '@/lib/site'

/**
 * Wordmark logo loaded from /logo.png.
 * `tone="dark"`  — header: brand icon container, white mark on brand, dark wordmark (original brand colors).
 * `tone="light"` — footer on dark background: logo mark rendered fully white via brightness(0) invert(1),
 *                  white wordmark, no light circle that would clash.
 */
export function Logo({ className, tone = 'dark' }: { className?: string; tone?: 'dark' | 'light' }) {
  const light = tone === 'light'
  return (
    <Link
      href="/"
      aria-label={pick(site.name, 'en')}
      className={cx('flex items-center gap-2.5', className)}
    >
      <span
        className={cx(
          'grid size-10 place-items-center rounded-xl',
          light
            ? 'bg-white/10 ring-1 ring-white/15'
            : 'bg-brand shadow-[0_12px_24px_-14px_rgba(26,0,168,0.9)]',
        )}
      >
        <Image
          src="/logo.png"
          alt=""
          className="size-6 object-contain"
          style={{ filter: 'brightness(0) invert(1)' }}
          width={24}
          height={24}
          draggable={false}
          priority={false}
        />
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={cx(
            'text-[15px] font-extrabold tracking-tight',
            light ? 'text-white' : 'text-ink',
          )}
        >
          ALPHA
        </span>
        <span
          className={cx(
            'mt-0.5 text-[10px] font-semibold tracking-[0.28em]',
            light ? 'text-white/70' : 'text-brand',
          )}
        >
          SOLUTIONS
        </span>
      </span>
    </Link>
  )
}
