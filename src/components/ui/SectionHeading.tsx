import { cx } from '@/lib/cx'

type Props = {
  eyebrow?: string
  title: string
  description?: string
  align?: 'start' | 'center'
  className?: string
}

export function SectionHeading({ eyebrow, title, description, align = 'start', className }: Props) {
  return (
    <div className={cx('max-w-2xl', align === 'center' && 'mx-auto text-center', className)}>
      {eyebrow ? (
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">{eyebrow}</p>
      ) : null}
      <h2 className="mt-3 text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h2>
      {description ? <p className="mt-3 text-sm leading-relaxed text-ink-soft sm:text-base">{description}</p> : null}
    </div>
  )
}
