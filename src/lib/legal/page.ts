import { cache } from 'react'
import { getTranslations } from 'next-intl/server'
import { coerceDraft, resolveLegalPage, type LegalDraft, type ResolvedLegalPage } from './content'
import { LEGAL_PAGES, type LegalRoute } from './meta'
import { getLegalPageRow } from './queries'

/**
 * Resolves one legal page for a locale: real database content when the row is
 * published and free of placeholder copy, the curated messages draft otherwise.
 */
export const getLegalContent = cache(
  async (route: LegalRoute, locale: string): Promise<ResolvedLegalPage> => {
    const definition = LEGAL_PAGES[route]
    const [row, t] = await Promise.all([
      getLegalPageRow(definition.dbSlug),
      getTranslations({ locale, namespace: 'legal' }),
    ])
    const draft: LegalDraft = coerceDraft(t.raw(`pages.${definition.messageKey}`))
    return resolveLegalPage({ row, draft, locale })
  },
)
