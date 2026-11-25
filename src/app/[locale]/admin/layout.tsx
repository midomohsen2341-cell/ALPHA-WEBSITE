import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { adminSurfaceAllowed } from '@/lib/admin/surface'

/**
 * The outermost `/admin` boundary: does this deployment serve the dashboard
 * at all?
 *
 * It sits above both children — the MFA screens and the dashboard group — so
 * `/admin/mfa/enroll` and `/admin/mfa/verify` are exactly as invisible on the
 * storefront origin as `/admin` itself: a plain 404, no redirect, no login
 * prompt. Authorization is *not* decided here; each child enforces its own
 * level (see `(dashboard)/layout.tsx` and `mfa/layout.tsx`).
 */
export const metadata: Metadata = {
  title: 'Dashboard',
  robots: { index: false, follow: false, nocache: true },
}

export default async function AdminRootLayout({ children }: { children: React.ReactNode }) {
  // Defence in depth: `src/proxy.ts` already answers 404 for these paths on the
  // storefront deployment. Re-check here so a missing matcher, a direct RSC
  // request or an edge bypass can never render any admin screen on the shop.
  const host = (await headers()).get('host')
  if (!adminSurfaceAllowed(host)) notFound()

  return children
}
