import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cx } from '@/lib/cx'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

/**
 * Shared button skin. Exported separately so a link (`next/link`) can look like
 * a button without nesting one interactive element inside another.
 *
 * Mobile keeps a 44px tap target; `sm` only shrinks on wider screens.
 */
export function buttonStyles({
  variant = 'primary',
  size = 'md',
  block = false,
  className,
}: {
  variant?: ButtonVariant
  size?: ButtonSize
  block?: boolean
  className?: string
} = {}): string {
  return cx(
    'inline-flex select-none items-center justify-center gap-2 rounded-control border font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-out active:translate-y-px disabled:pointer-events-none disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
    size === 'sm' && 'min-h-11 px-4 text-xs sm:min-h-9',
    size === 'md' && 'h-11 px-5 text-sm',
    size === 'lg' && 'h-12 px-6 text-base',
    variant === 'primary' && 'border-transparent bg-brand-fill text-white shadow-xs hover:bg-brand-fill-hover',
    variant === 'secondary' &&
      'border-line-strong bg-surface text-ink shadow-xs hover:border-brand/40 hover:bg-brand-tint/60',
    variant === 'ghost' && 'border-transparent bg-transparent text-ink-soft hover:bg-surface-2 hover:text-ink',
    variant === 'danger' && 'border-transparent bg-danger-fill text-white hover:bg-danger-fill-hover',
    block && 'w-full',
    className,
  )
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
  block?: boolean
  loading?: boolean
  /** Rendered before the label; hidden while loading to keep the size stable. */
  icon?: ReactNode
}

export function Button({
  variant = 'primary',
  size = 'md',
  block = false,
  loading = false,
  icon,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonStyles({ variant, size, block, className })}
      {...rest}
    >
      {loading ? (
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      ) : (
        icon
      )}
      {children}
    </button>
  )
}
