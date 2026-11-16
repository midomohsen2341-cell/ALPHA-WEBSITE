import { cx } from '@/lib/cx'

const marks = ['VISA', 'Mastercard', 'Meeza', 'Cash']

/** Neutral payment badges. Real payment branding is added with checkout. */
export function PaymentMarks({ className }: { className?: string }) {
  return (
    <ul className={cx('flex flex-wrap gap-2', className)}>
      {marks.map((mark) => (
        <li
          key={mark}
          className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-on-inverse-soft"
        >
          {mark}
        </li>
      ))}
    </ul>
  )
}
