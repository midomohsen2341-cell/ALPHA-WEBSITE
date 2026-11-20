import { ImageOff } from 'lucide-react'
import { cx } from '@/lib/cx'

/**
 * Neutral stand-in for a photo that is not on disk yet — no product claim.
 * Shared by the gallery frame and the lazily-loaded zoom overlay.
 */
export function MissingShot({
  className,
  compact,
  label,
}: {
  className?: string
  compact?: boolean
  label: string
}) {
  return (
    <div
      className={cx('flex flex-col items-center justify-center gap-2 bg-muted text-ink-muted', className)}
      aria-hidden="true"
    >
      <ImageOff className={compact ? 'size-5' : 'size-9'} />
      {compact ? null : <span className="text-xs font-medium">{label}</span>}
    </div>
  )
}
