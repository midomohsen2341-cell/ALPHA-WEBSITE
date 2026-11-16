import { describe, expect, it } from 'vitest'
import {
  bodyToMarkdown,
  countWords,
  formatBlogDate,
  localizedField,
  localizedParagraphs,
  readingTime,
} from './utils'

describe('readingTime', () => {
  it('returns one minute for an empty body', () => {
    expect(readingTime('')).toBe(1)
    expect(readingTime('   \n\n ')).toBe(1)
  })

  it('returns one minute for a short body', () => {
    expect(readingTime('A short note about camera placement.')).toBe(1)
  })

  it('rounds up to whole minutes at 200 words per minute', () => {
    const body = Array.from({ length: 420 }, () => 'word').join(' ')
    expect(readingTime(body)).toBe(3)
  })

  it('counts Arabic text the same way', () => {
    const body = Array.from({ length: 200 }, () => 'كاميرا').join(' ')
    expect(readingTime(body)).toBe(1)
    const longer = Array.from({ length: 401 }, () => 'كاميرا').join(' ')
    expect(readingTime(longer)).toBe(3)
  })

  it('ignores markdown syntax when counting', () => {
    expect(countWords('## Title\n\n**bold** and [link](https://example.com)')).toBe(4)
  })
})

describe('localizedField', () => {
  it('reads the requested language from a bilingual column', () => {
    expect(localizedField({ en: 'English', ar: 'عربي' }, 'ar')).toBe('عربي')
  })

  it('falls back to the other language and handles plain strings', () => {
    expect(localizedField({ en: 'English' }, 'ar')).toBe('English')
    expect(localizedField('plain', 'en')).toBe('plain')
    expect(localizedField(null, 'en')).toBe('')
  })
})

describe('localizedParagraphs', () => {
  const body = { en: ['First', 'Second'], ar: ['أول', 'ثاني'] }

  it('returns the paragraphs for the locale', () => {
    expect(localizedParagraphs(body, 'ar')).toEqual(['أول', 'ثاني'])
  })

  it('returns an empty list for missing content', () => {
    expect(localizedParagraphs(null, 'en')).toEqual([])
    expect(localizedParagraphs({ en: [] }, 'en')).toEqual([])
  })

  it('builds markdown with a blank line between paragraphs', () => {
    expect(bodyToMarkdown(body, 'en')).toBe('First\n\nSecond')
  })
})

describe('formatBlogDate', () => {
  it('formats with Latin digits in Arabic', () => {
    expect(formatBlogDate('2026-09-14T00:00:00+00:00', 'ar')).toContain('2026')
    expect(formatBlogDate('2026-09-14T00:00:00+00:00', 'en')).toBe('14 September 2026')
  })

  it('returns an empty string for an invalid date', () => {
    expect(formatBlogDate('not-a-date', 'en')).toBe('')
  })
})
