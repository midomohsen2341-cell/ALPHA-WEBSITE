import { describe, expect, it } from 'vitest'
import { formatPhone, telHref } from './phone'

describe('telHref', () => {
  it('turns the stored local number into an international tel: link', () => {
    expect(telHref('01090665078')).toBe('tel:+201090665078')
  })

  it('accepts written forms and already-international values', () => {
    expect(telHref('+20 109 066 5078')).toBe('tel:+201090665078')
    expect(telHref('00201090665078')).toBe('tel:+201090665078')
    expect(telHref('0109-066-5078')).toBe('tel:+201090665078')
    expect(telHref('201090665078')).toBe('tel:+201090665078')
    expect(telHref('1090665078')).toBe('tel:+201090665078')
  })

  it('returns null for values it cannot trust', () => {
    expect(telHref('')).toBeNull()
    expect(telHref('   ')).toBeNull()
    expect(telHref('phone')).toBeNull()
    expect(telHref(null)).toBeNull()
    expect(telHref(undefined)).toBeNull()
    expect(telHref('12')).toBeNull()
  })
})

describe('formatPhone', () => {
  it('groups the stored local number for display', () => {
    expect(formatPhone('01090665078')).toBe('0109 066 5078')
  })

  it('normalises an international value back to the local display form', () => {
    expect(formatPhone('+201090665078')).toBe('0109 066 5078')
  })

  it('returns an empty string when there is nothing to show', () => {
    expect(formatPhone('')).toBe('')
    expect(formatPhone(null)).toBe('')
  })
})
