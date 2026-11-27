import { redirect } from 'next/navigation'
import { setRequestLocale } from 'next-intl/server'
import { MfaEnrollForm } from '@/components/admin/MfaEnrollForm'
import { getStaffAccess } from '@/lib/auth/staff-check'

/**
 * Enrollment screen: staff with a password-only session and no verified factor.
 *
 * The page re-reads the gate itself so a direct request cannot skip the layout's
 * decision, and bounces to the challenge when a factor already exists.
 */
export default async function AdminMfaEnrollPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)

  const access = await getStaffAccess()
  if (access.status !== 'mfa_required') redirect(`/${locale}/admin`)
  if (access.next === 'verify') redirect(`/${locale}/admin/mfa/verify`)

  return <MfaEnrollForm locale={locale} />
}
