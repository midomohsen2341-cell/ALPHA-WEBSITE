import { redirect } from 'next/navigation'
import { LEGACY_POLICY_REDIRECTS } from '@/lib/legal/meta'

/** Public page: no per-request state, so it can be served from ISR. */
export const revalidate = 300

/**
 * Legacy policy URLs.
 *
 * The five policies now live at their full slugs (/privacy-policy,
 * /terms-of-service, /shipping-policy, /refund-policy, /warranty-terms), also
 * redirected in `next.config.ts`. This route keeps old inbound links working for
 * both locales instead of 404ing them.
 */
type Props = { params: Promise<{ locale: string; slug: string }> }

export default async function LegacyPolicyPage({ params }: Props) {
  const { locale, slug } = await params
  const target = LEGACY_POLICY_REDIRECTS[slug]
  redirect(target ? `/${locale}/${target}` : `/${locale}/privacy-policy`)
}
