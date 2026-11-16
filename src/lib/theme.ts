/**
 * Theme helpers. Everything here is pure so it can be unit-tested and reused by
 * the inline no-flash script (which inlines the same rules, see ThemeScript).
 */
export const THEME_STORAGE_KEY = 'alpha-theme'

export const THEME_MODES = ['light', 'dark', 'system'] as const
export type ThemeMode = (typeof THEME_MODES)[number]
export type ResolvedTheme = 'light' | 'dark'

/** Anything unknown (missing key, old value, tampered storage) means "system". */
export function parseMode(value: unknown): ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system'
}

/** Turns a stored mode into the theme that is actually painted. */
export function resolveTheme(mode: ThemeMode, systemPrefersDark: boolean): ResolvedTheme {
  if (mode === 'system') return systemPrefersDark ? 'dark' : 'light'
  return mode
}

/** Cycle used by the header button and keyboard users: light -> dark -> system. */
export function nextMode(mode: ThemeMode): ThemeMode {
  return mode === 'light' ? 'dark' : mode === 'dark' ? 'system' : 'light'
}

/** Label key for the mode, matching messages/{en,ar}.json -> theme.* */
export function modeLabelKey(mode: ThemeMode): 'light' | 'dark' | 'system' {
  return mode
}
