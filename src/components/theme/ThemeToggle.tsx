'use client'

import { Moon, Sun } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { cx } from '@/lib/cx'
import { useTheme } from './ThemeProvider'

/**
 * Header control: one click flips between light and dark. The icon is chosen by
 * CSS (`dark:` reads the resolved [data-theme]), so the server and the client
 * render exactly the same markup. "System" stays reachable from the drawer.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const t = useTranslations('theme')
  const { resolved, setMode } = useTheme()

  return (
    <button
      type="button"
      onClick={() => setMode(resolved === 'dark' ? 'light' : 'dark')}
      aria-label={t('toggle')}
      title={t('toggle')}
      className={cx(
        'relative grid size-9 place-items-center rounded-full border border-line text-ink-soft transition hover:border-brand/30 hover:text-brand',
        className,
      )}
    >
      <Sun className="size-[18px] dark:hidden" aria-hidden="true" />
      <Moon className="hidden size-[18px] dark:block" aria-hidden="true" />
    </button>
  )
}
