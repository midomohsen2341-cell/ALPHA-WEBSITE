import { describe, expect, it } from 'vitest'
import { formatFileSize, safeFileUrl } from './queries'

describe('safeFileUrl', () => {
  it('keeps https, http and root-relative links', () => {
    expect(safeFileUrl('https://example.com/a.pdf')).toBe('https://example.com/a.pdf')
    expect(safeFileUrl('http://example.com/a.pdf')).toBe('http://example.com/a.pdf')
    expect(safeFileUrl('/downloads/a.pdf')).toBe('/downloads/a.pdf')
  })

  it('rejects javascript, protocol-relative and empty values', () => {
    expect(safeFileUrl('javascript:alert(1)')).toBeNull()
    expect(safeFileUrl('//evil.example/a.pdf')).toBeNull()
    expect(safeFileUrl('data:text/html,hi')).toBeNull()
    expect(safeFileUrl('   ')).toBeNull()
    expect(safeFileUrl(null)).toBeNull()
  })
})

describe('formatFileSize', () => {
  it('formats kilobytes and megabytes', () => {
    expect(formatFileSize(2048)).toBe('2 KB')
    expect(formatFileSize(1024 * 1024 * 3)).toBe('3.0 MB')
    expect(formatFileSize(1024 * 1024 * 15)).toBe('15 MB')
  })

  it('returns null for unknown or invalid sizes', () => {
    expect(formatFileSize(null)).toBeNull()
    expect(formatFileSize(0)).toBeNull()
    expect(formatFileSize(Number.NaN)).toBeNull()
  })
})
