import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { cx } from '@/lib/cx'

/**
 * Form primitives.
 *
 * `id` is required so the label, hint and error can be wired with
 * htmlFor / aria-describedby / aria-invalid without a client hook (these
 * components therefore work inside server components too).
 */
export function controlStyles({ invalid = false, className }: { invalid?: boolean; className?: string } = {}): string {
  return cx(
    'block w-full min-h-11 rounded-control border border-line-strong bg-surface px-3 py-2.5 text-sm text-ink shadow-xs transition-[border-color,box-shadow] duration-150 ease-out',
    'placeholder:text-ink-subtle',
    'hover:border-brand/40',
    'focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
    'disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-subtle',
    invalid && 'border-danger focus-visible:border-danger',
    className,
  )
}

type FieldShellProps = {
  id: string
  label: string
  hint?: string
  error?: string
  required?: boolean
  className?: string
  children: ReactNode
}

function FieldShell({ id, label, hint, error, required, className, children }: FieldShellProps) {
  return (
    <div className={cx('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
        {required ? (
          <span className="ms-1 text-danger" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-ink-subtle">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

/**
 * The descriptive ids a control needs. Exported for custom controls that want
 * the same wiring without the wrapper.
 */
export function fieldAria(id: string, { hint, error }: { hint?: string; error?: string }) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  return {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
  } as const
}

export function Input({
  id,
  label,
  hint,
  error,
  required,
  className,
  fieldClassName,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  id: string
  label: string
  hint?: string
  error?: string
  fieldClassName?: string
}) {
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} required={required} className={fieldClassName}>
      <input {...fieldAria(id, { hint, error })} required={required} className={controlStyles({ invalid: !!error, className })} {...rest} />
    </FieldShell>
  )
}

export function Textarea({
  id,
  label,
  hint,
  error,
  required,
  className,
  fieldClassName,
  rows = 4,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  id: string
  label: string
  hint?: string
  error?: string
  fieldClassName?: string
}) {
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} required={required} className={fieldClassName}>
      <textarea
        {...fieldAria(id, { hint, error })}
        required={required}
        rows={rows}
        className={controlStyles({ invalid: !!error, className })}
        {...rest}
      />
    </FieldShell>
  )
}

export function Select({
  id,
  label,
  hint,
  error,
  required,
  className,
  fieldClassName,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & {
  id: string
  label: string
  hint?: string
  error?: string
  fieldClassName?: string
}) {
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} required={required} className={fieldClassName}>
      <select
        {...fieldAria(id, { hint, error })}
        required={required}
        className={controlStyles({ invalid: !!error, className: cx('pe-9', className) })}
        {...rest}
      >
        {children}
      </select>
    </FieldShell>
  )
}

/** Inline form-level error, announced to screen readers. */
export function FormError({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      role="alert"
      className={cx(
        'rounded-control border border-danger/30 bg-danger-soft px-3 py-2 text-sm font-medium text-danger',
        className,
      )}
    >
      {children}
    </p>
  )
}
