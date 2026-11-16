import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ActionForm } from '@/components/admin/ActionForm'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { faqFields } from '@/components/admin/FaqFields'
import { saveFaqAction } from '@/lib/admin/actions'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { listFaqs } from '@/lib/admin/queries'

export default async function AdminContentPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)

  const access = await getAdminAccess()
  if (access.status !== 'ok' || !can.manageCatalogue(access.session.role)) return <AdminDenied />

  const t = await getTranslations('admin')
  const faqs = await listFaqs()
  const labels = {
    question: t('content.question'),
    answer: t('content.answer'),
    category: t('content.category'),
    order: t('content.order'),
    active: t('content.active'),
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('content.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('content.description')}</p>
      </header>

      <ActionForm
        action={saveFaqAction}
        submitLabel={t('common.create')}
        className="rounded-card border border-line bg-surface p-4 shadow-card"
      >
        <h2 className="text-sm font-semibold text-ink">{t('content.addFaq')}</h2>
        {faqFields(locale, labels)}
      </ActionForm>

      <div className="space-y-3">
        {faqs.length === 0 ? (
          <p className="rounded-card border border-line bg-surface px-4 py-10 text-center text-sm text-ink-soft">
            {t('content.empty')}
          </p>
        ) : (
          faqs.map((faq) => (
            <details key={faq.id} className="rounded-card border border-line bg-surface p-4 shadow-card">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                <span className="font-medium text-ink">{faq.question[locale === 'ar' ? 'ar' : 'en']}</span>
                <span
                  className={
                    faq.is_active
                      ? 'rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-ink-soft'
                  }
                >
                  {faq.is_active ? t('common.active') : t('common.inactive')}
                </span>
                <span className="ms-auto text-[11px] font-semibold text-brand">{t('common.edit')}</span>
              </summary>
              <div className="mt-3 border-t border-line pt-3">
                <ActionForm action={saveFaqAction} submitLabel={t('common.save')}>
                  {faqFields(locale, labels, {
                    id: faq.id,
                    questionEn: faq.question.en,
                    questionAr: faq.question.ar,
                    answerEn: faq.answer.en,
                    answerAr: faq.answer.ar,
                    category: faq.category,
                    sort: faq.sort_order,
                    active: faq.is_active,
                  })}
                </ActionForm>
              </div>
            </details>
          ))
        )}
      </div>
    </div>
  )
}
