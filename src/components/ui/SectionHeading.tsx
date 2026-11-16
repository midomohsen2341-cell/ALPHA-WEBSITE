import type { ReactNode } from 'react'
import { cx } from '@/lib/cx'

type Props = {
  eyebrow?: string
  title: string
  description?: string
  align?: 'start' | 'center'
  /** Optional trailing action (usually a link) aligned with the title. */
  action?: ReactNode
  className?: string
  /** Optional id so a surrounding section can point `aria-labelledby` at it. */
  titleId?: string
  as?: 'h1' | 'h2'
}

/**
 * Section header used by every page: eyebrow, title, one-line description and
 * an optional action. Keeps headings on the shared type scale.
 */
export function SectionHeading({
  eyebrow,
  title,
  description,
  align = 'start',
  action,
  className,
  titleId,
  as: Heading = 'h2',
}: Props) {
  return (
    <div
      className={cx(
        'flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between',
        align === 'center' && 'sm:flex-col sm:items-center',
        className,
      )}
    >
      <div className={cx('max-w-2xl', align === 'center' && 'mx-auto text-center')}>
        {eyebrow ? (
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">{eyebrow}</p>
        ) : null}
        <Heading
          id={titleId}
          className={cx(
            'font-bold tracking-tight text-balance text-ink',
            eyebrow && 'mt-2',
            Heading === 'h1' ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl',
          )}
        >
          {title}
        </Heading>
        {description ? (
          <p className="measure mt-3 text-sm leading-relaxed text-ink-soft sm:text-base">{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}
