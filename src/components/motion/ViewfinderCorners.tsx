import { cx } from '@/lib/cx'

/**
 * Camera viewfinder brackets. Purely decorative: they appear on hover and on
 * keyboard focus inside the card (CSS `:focus-within`), and are hidden from
 * assistive tech. Placement is logical (`inset-inline-*`), so the brackets
 * follow the document direction in Arabic.
 */
export function ViewfinderCorners({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cx('pointer-events-none', className)}>
      <span className="vf-corner vf-tl" />
      <span className="vf-corner vf-tr" />
      <span className="vf-corner vf-bl" />
      <span className="vf-corner vf-br" />
    </span>
  )
}
