import type { Metadata } from 'next'
import { getLegalContent } from '@/lib/legal/page'
import type { LegalRoute } from '@/lib/legal/meta'

/**
 * Localized metadata for a legal page: title, description, canonical, hreflang
 * and Open Graph. Titles come from the resolved content (database when real,
 * the curated draft otherwise), so the five pages never share a title.
 */
export async function legalMetadata(
  route: LegalRoute,
  params: Promise<{ locale: string }>,
): Promise<Metadata> {
  const { locale } = await params
  const content = await getLegalContent(route, locale)
  const url = `/${locale}/${route}`

  return {
    title: content.title,
    description: content.description,
    alternates: {
      canonical: url,
      languages: {
        en: `/en/${route}`,
        ar: `/ar/${route}`,
        'x-default': `/en/${route}`,
      },
    },
    openGraph: {
      type: 'article',
      title: content.title,
      description: content.description,
      url,
      locale: locale === 'ar' ? 'ar_EG' : 'en_US',
      images: ['/opengraph-image.png'],
    },
  }
}
