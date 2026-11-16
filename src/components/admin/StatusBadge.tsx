import { cx } from '@/lib/cx'

const TONES: Record<string, string> = {
  pending: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  confirmed: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  processing: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
  shipped: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  delivered: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  cancelled: 'bg-red-500/10 text-red-600 dark:text-red-400',
  refunded: 'bg-slate-500/10 text-slate-600 dark:text-slate-300',
  paid: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  authorized: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  failed: 'bg-red-500/10 text-red-600 dark:text-red-400',
  published: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  draft: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  archived: 'bg-slate-500/10 text-slate-600 dark:text-slate-300',
  new: 'bg-brand-tint text-brand',
  read: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  replied: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
}

/** Small pill used for order/payment/product/message states. */
export function StatusBadge({ value, label }: { value: string; label: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
        TONES[value] ?? 'bg-muted text-ink-soft',
      )}
    >
      {label}
    </span>
  )
}
