import type { LocalizedText } from './catalog'

/** Brand and contact details used across the storefront. */
export const site = {
  name: { en: 'Alpha Solutions', ar: 'ألفا سوليوشنز' } satisfies LocalizedText,
  phone: '01090665078',
  phoneHref: 'tel:+201090665078',
  whatsapp: '01203361381',
  whatsappHref: 'https://wa.me/201203361381',
  email: 'info@alpha-eg.com',
  emailHref: 'mailto:info@alpha-eg.com',
  address: { en: 'Cairo, Egypt', ar: 'القاهرة، مصر' } satisfies LocalizedText,
  hours: {
    en: 'Saturday – Thursday, 9:00 – 18:00',
    ar: 'السبت – الخميس، 9:00 – 6:00 م',
  } satisfies LocalizedText,
  /** Filled from the settings table once it exists; empty hides the row. */
  socials: [] as { label: string; href: string }[],
}

/** Builds a WhatsApp link with an optional pre-filled message. */
export function whatsappLink(message?: string): string {
  return message ? `${site.whatsappHref}?text=${encodeURIComponent(message)}` : site.whatsappHref
}
