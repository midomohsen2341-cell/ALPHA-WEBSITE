'use client'

import { useSyncExternalStore } from 'react'
import { useTranslations } from 'next-intl'
import { cx } from '@/lib/cx'
import { THEME_MODES, type ThemeMode } from '@/lib/theme'
import { useTheme } from './ThemeProvider'

/**
 * Drawer control: light / dark / system explicitly.
 * `aria-pressed` is only rendered after mount so the server and the first
 * client render agree (the stored mode is not known while rendering on the
 * server), which keeps hydration clean.
 */
export function ThemeSegmented({ className }: { className?: string }) {
  const t = useTranslations('theme')
  const { mode, setMode } = useTheme()
  // False on the server and during hydration, true afterwards. Using
  // useSyncExternalStore avoids a setState-in-effect cascading render.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )

  return (
    <div role="group" aria-label={t('label')} className={cx('grid grid-cols-3 gap-1', className)}>
      {THEME_MODES.map((option: ThemeMode) => {
        const active = mounted && mode === option
        return (
          <button
            key={option}
            type="button"
            onClick={() => setMode(option)}
            aria-pressed={mounted ? active : undefined}
            className={cx(
              'rounded-full px-2 py-2 text-[11px] font-semibold transition',
              active ? 'bg-brand-fill text-white' : 'text-ink-soft hover:bg-brand-tint hover:text-brand',
            )}
          >
            {t(option)}
          </button>
        )
      })}
    </div>
  )
}
