import { describe, expect, it } from 'vitest'
import {
  nextMode,
  parseMode,
  resolveTheme,
  THEME_MODES,
  THEME_STORAGE_KEY,
  type ThemeMode,
} from './theme'

describe('parseMode', () => {
  it('accepts the three valid modes', () => {
    expect(parseMode('light')).toBe('light')
    expect(parseMode('dark')).toBe('dark')
    expect(parseMode('system')).toBe('system')
  })

  it('falls back to system for anything else', () => {
    // A missing key, a stale value or a tampered one must never throw.
    expect(parseMode(null)).toBe('system')
    expect(parseMode(undefined)).toBe('system')
    expect(parseMode('')).toBe('system')
    expect(parseMode('DARK')).toBe('system')
    expect(parseMode(42)).toBe('system')
  })

  it('uses a namespaced storage key', () => {
    expect(THEME_STORAGE_KEY).toBe('alpha-theme')
  })
})

describe('resolveTheme', () => {
  it('follows the OS when the mode is system', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('lets an explicit choice override the OS', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
})

describe('nextMode', () => {
  it('cycles light -> dark -> system -> light', () => {
    expect(nextMode('light')).toBe('dark')
    expect(nextMode('dark')).toBe('system')
    expect(nextMode('system')).toBe('light')
  })

  it('only ever returns a known mode', () => {
    for (const mode of THEME_MODES as readonly ThemeMode[]) {
      expect(THEME_MODES).toContain(nextMode(mode))
    }
  })
})
