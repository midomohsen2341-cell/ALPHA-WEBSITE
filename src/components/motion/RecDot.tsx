import { cx } from '@/lib/cx'

type Props = {
  /** Word shown next to the dot, e.g. "Live". */
  label: string
  tone?: 'danger' | 'success'
  className?: string
}

/**
 * The REC dot: a small pulsing indicator for live content (dashboard clock,
 * support availability). The pulse is a CSS animation that the global
 * reduced-motion rules switch off.
 */
export function RecDot({ label, tone = 'danger', className }: Props) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em]',
        tone === 'danger' ? 'text-danger' : 'text-success',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cx('rec-dot size-1.5 rounded-full', tone === 'danger' ? 'bg-danger-fill' : 'bg-success')}
      />
      {label}
    </span>
  )
}
