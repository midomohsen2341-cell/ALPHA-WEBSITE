'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { beginEnrollmentAction, verifyTotpAction } from '@/lib/auth/mfa-actions'
import { Input } from '@/components/ui/Field'

/**
 * TOTP enrollment for a staff account that has no verified factor.
 *
 * Two steps in one screen because they share the secret: "start" creates the
 * unverified factor and shows the QR/secret Supabase returned, "verify" proves
 * the authenticator works and upgrades this session to aal2.
 *
 * The QR and the secret live in component state only — they are never written
 * to storage, the URL, a cookie or a log line, and a reload simply starts over
 * (the server removes the abandoned unverified factor on the next start).
 */
export function MfaEnrollForm({ locale }: { locale: string }) {
  const t = useTranslations('admin.mfa')
  const [enroll, startEnrollment, enrolling] = useActionState(beginEnrollmentAction, null)
  const [verify, submitCode, verifying] = useActionState(verifyTotpAction, null)

  const errorText = (code: string | undefined) =>
    code && t.has(`errors.${code}`) ? t(`errors.${code}`) : t('errors.generic')

  if (!enroll?.ok) {
    return (
      <div className="space-y-4">
        <h2 className="text-sm font-semibold text-ink">{t('enrollHeading')}</h2>
        <p className="text-sm leading-relaxed text-ink-soft">{t('enrollBody')}</p>
        <ol className="list-inside list-decimal space-y-1 text-xs leading-relaxed text-ink-soft">
          <li>{t('enrollStepApp')}</li>
          <li>{t('enrollStepScan')}</li>
          <li>{t('enrollStepCode')}</li>
        </ol>
        <form action={startEnrollment}>
          <button
            type="submit"
            disabled={enrolling}
            className="inline-flex w-full items-center justify-center rounded-full bg-brand-fill px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-fill-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {enrolling ? t('working') : t('enrollStart')}
          </button>
          {enroll && !enroll.ok ? (
            <p role="alert" className="mt-3 text-xs font-medium text-red-600">
              {errorText(enroll.error)}
            </p>
          ) : null}
        </form>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <h2 className="text-sm font-semibold text-ink">{t('enrollHeading')}</h2>
      <p className="text-sm leading-relaxed text-ink-soft">{t('scanHint')}</p>

      <div className="flex justify-center">
        {/* A data-URI SVG from Supabase. An <img> cannot run script from it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={enroll.qrCode}
          alt={t('qrAlt')}
          width={180}
          height={180}
          className="size-44 rounded-card border border-line bg-white p-2"
        />
      </div>

      <div className="rounded-control border border-line bg-surface-2 px-3 py-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft/70">{t('secretLabel')}</p>
        <code dir="ltr" className="mt-1 block select-all break-all font-mono text-xs tracking-wider text-ink">
          {enroll.secret}
        </code>
        <p className="mt-1 text-[11px] leading-relaxed text-ink-soft/70">{t('secretHint')}</p>
      </div>

      <form action={submitCode} className="space-y-3">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="next" value={`/${locale}/admin`} />
        <Input
          id="mfa-code"
          name="code"
          label={t('codeLabel')}
          hint={t('codeHint')}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
          autoFocus
          dir="ltr"
          placeholder="123 456"
          className="text-center font-mono text-lg tracking-[0.4em]"
        />
        <button
          type="submit"
          disabled={verifying}
          className="inline-flex w-full items-center justify-center rounded-full bg-brand-fill px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-fill-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {verifying ? t('working') : t('submitEnroll')}
        </button>
        {verify && !verify.ok ? (
          <p role="alert" className="text-xs font-medium text-red-600">
            {errorText(verify.error)}
          </p>
        ) : null}
      </form>
    </div>
  )
}
