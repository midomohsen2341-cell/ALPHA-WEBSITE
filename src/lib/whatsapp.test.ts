import { describe, expect, it } from 'vitest'
import {
  buildWhatsAppMessage,
  normalizeWhatsAppNumber,
  stripTitleSuffix,
  truncateTitle,
  whatsappHref,
  DEFAULT_WHATSAPP_NUMBER,
  WHATSAPP_TITLE_MAX,
} from './whatsapp'

describe('normalizeWhatsAppNumber', () => {
  it('turns the stored local number into international digits', () => {
    expect(normalizeWhatsAppNumber(DEFAULT_WHATSAPP_NUMBER)).toBe('201203361381')
  })

  it('accepts common written forms', () => {
    expect(normalizeWhatsAppNumber('201203361381')).toBe('201203361381')
    expect(normalizeWhatsAppNumber('+20 120 336 1381')).toBe('201203361381')
    expect(normalizeWhatsAppNumber('0020 120 336 1381')).toBe('201203361381')
    expect(normalizeWhatsAppNumber('0120-336-1381')).toBe('201203361381')
    expect(normalizeWhatsAppNumber('1203361381')).toBe('201203361381')
  })

  it('rejects empty, short and non-numeric values', () => {
    expect(normalizeWhatsAppNumber('')).toBeNull()
    expect(normalizeWhatsAppNumber('   ')).toBeNull()
    expect(normalizeWhatsAppNumber('abc')).toBeNull()
    expect(normalizeWhatsAppNumber('12345')).toBeNull()
    expect(normalizeWhatsAppNumber(null)).toBeNull()
    expect(normalizeWhatsAppNumber(undefined)).toBeNull()
  })
})

describe('truncateTitle', () => {
  it('keeps short titles untouched and collapses whitespace', () => {
    expect(truncateTitle('IP Bullet Camera')).toBe('IP Bullet Camera')
    expect(truncateTitle('  IP   Bullet  Camera ')).toBe('IP Bullet Camera')
  })

  it('cuts long titles to the limit with one ellipsis', () => {
    const long = 'NVR 8 channel recorder with 2TB drive and installation package for a large villa'
    const cut = truncateTitle(long)
    expect(cut.length).toBeLessThanOrEqual(WHATSAPP_TITLE_MAX)
    expect(cut.endsWith('…')).toBe(true)
    expect(cut.slice(0, -1)).not.toContain('…')
  })

  it('handles Arabic titles without breaking characters', () => {
    const arabic = 'كاميرا مراقبة خارجية بدقة 8 ميجابكسل مع تركيب'
    expect(truncateTitle(arabic)).toBe(arabic)
    const cut = truncateTitle(arabic, 20)
    expect(cut.length).toBeLessThanOrEqual(20)
    expect(cut.endsWith('…')).toBe(true)
  })
})

describe('buildWhatsAppMessage', () => {
  it('names the page in English', () => {
    expect(
      buildWhatsAppMessage({ locale: 'en', title: 'Privacy Policy', url: 'https://alpha-eg.com/en/privacy-policy' }),
    ).toBe('Hello Alpha Solutions, I have a question about "Privacy Policy" — https://alpha-eg.com/en/privacy-policy')
  })

  it('names the page in Arabic', () => {
    const message = buildWhatsAppMessage({
      locale: 'ar',
      title: 'كاميرا مراقبة',
      url: 'https://alpha-eg.com/ar/products/camera',
    })
    expect(message).toContain('كاميرا مراقبة')
    expect(message).toContain('https://alpha-eg.com/ar/products/camera')
    expect(message.startsWith('مرحبًا')).toBe(true)
  })

  it('falls back to "this page" wording when the title is empty', () => {
    expect(buildWhatsAppMessage({ locale: 'en', title: '', url: 'https://x.test/en' })).toContain('this page')
    expect(buildWhatsAppMessage({ locale: 'ar', title: '   ', url: 'https://x.test/ar' })).toContain('الصفحة دي')
  })

  it('treats an unknown locale as English', () => {
    expect(buildWhatsAppMessage({ locale: 'fr', title: 'T', url: 'u' })).toContain('Hello')
  })

  it('truncates a very long title inside the message', () => {
    const message = buildWhatsAppMessage({
      locale: 'en',
      title: 'A'.repeat(200),
      url: 'https://alpha-eg.com/en/x',
    })
    expect(message.length).toBeLessThan(200)
    expect(message).toContain('…')
  })
})

describe('whatsappHref', () => {
  it('builds the wa.me base URL from the stored local number', () => {
    expect(whatsappHref(DEFAULT_WHATSAPP_NUMBER)).toBe('https://wa.me/201203361381')
  })

  it('encodes Arabic and reserved characters exactly once', () => {
    const message = 'مرحبًا، سؤال عن «كاميرا» & 8MP #1?'
    const href = whatsappHref('01203361381', message)
    expect(href).toBe(`https://wa.me/201203361381?text=${encodeURIComponent(message)}`)
    expect(decodeURIComponent(href!.split('text=')[1])).toBe(message)
    expect(href).not.toContain(' ')
  })

  it('returns null for an unusable number instead of a broken link', () => {
    expect(whatsappHref('')).toBeNull()
    expect(whatsappHref('abc')).toBeNull()
    expect(whatsappHref(null, 'hi')).toBeNull()
  })
})

describe('stripTitleSuffix', () => {
  it('removes the English site suffix', () => {
    expect(stripTitleSuffix('How many cameras does a shop need? | Alpha Solutions')).toBe(
      'How many cameras does a shop need?',
    )
  })

  it('removes the Arabic site suffix', () => {
    expect(stripTitleSuffix('كام كاميرا يحتاج المحل؟ | ألفا سوليوشنز')).toBe('كام كاميرا يحتاج المحل؟')
  })

  it('leaves a title without a suffix alone', () => {
    expect(stripTitleSuffix('8-Channel NVR with 2TB')).toBe('8-Channel NVR with 2TB')
  })

  it('does not cut a dash inside a product name', () => {
    expect(stripTitleSuffix('8-Channel NVR | Alpha Solutions')).toBe('8-Channel NVR')
  })

  it('returns empty for a title that is only the site name', () => {
    expect(stripTitleSuffix('Alpha Solutions')).toBe('')
    expect(stripTitleSuffix('Alpha Solutions | Alpha Solutions')).toBe('')
    expect(stripTitleSuffix(' | Alpha Solutions ')).toBe('')
  })

  it('accepts other separators and case', () => {
    expect(stripTitleSuffix('Offers — alpha solutions')).toBe('Offers')
    expect(stripTitleSuffix('Offers - Alpha Solutions')).toBe('Offers')
  })
})

describe('buildWhatsAppMessage with a long title', () => {
  it('cuts the article name, never the site suffix', () => {
    const title = `${'A very long article title about cameras and networks '.repeat(2)}| Alpha Solutions`
    const message = buildWhatsAppMessage({ locale: 'en', title, url: 'https://example.com/en/blog/x' })
    expect(message).not.toContain('Alpha Solutions"')
    expect(message).toContain('…')
  })

  it('falls back to the generic wording for a suffix-only title', () => {
    const message = buildWhatsAppMessage({
      locale: 'en',
      title: 'Alpha Solutions | Alpha Solutions',
      url: 'https://example.com/en',
    })
    expect(message).toBe('Hello Alpha Solutions, I have a question about this page — https://example.com/en')
  })
})
