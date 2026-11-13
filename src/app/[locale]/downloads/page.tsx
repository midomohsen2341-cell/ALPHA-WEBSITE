import type { Metadata } from 'next'
import { FileText, MessageCircle } from 'lucide-react'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { CtaBanner } from '@/components/ui/CtaBanner'
import { PageHeader } from '@/components/ui/PageHeader'
import { Reveal } from '@/components/ui/Reveal'
import { whatsappLink } from '@/lib/site'

type Props = { params: Promise<{ locale: string }> }
type Item = { title: string; description: string }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'downloads' })
  return { title: t('eyebrow'), description: t('pageDescription') }
}

export default async function DownloadsPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)

  const [t, tn] = await Promise.all([
    getTranslations('downloads'),
    getTranslations('nav'),
  ])
  const items = t.raw('items') as Item[]

  return (
    <>
      <PageHeader
        eyebrow={t('eyebrow')}
        title={t('title')}
        description={t('description')}
        breadcrumb={[{ label: tn('home'), href: '/' }, { label: t('eyebrow') }]}
      />

      <Container className="py-12 sm:py-16">
        <div className="grid gap-4 md:grid-cols-3">
          {items.map((item, index) => (
            <Reveal key={item.title} delay={index * 0.04} className="h-full">
              <div className="flex h-full flex-col rounded-card border border-line bg-white p-6 shadow-card">
                <span className="grid size-11 place-items-center rounded-2xl bg-brand-tint text-brand">
                  <FileText className="size-5" strokeWidth={1.6} aria-hidden="true" />
                </span>
                <h2 className="mt-4 text-sm font-semibold text-ink">{item.title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{item.description}</p>
                <a
                  href={whatsappLink(item.title)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex items-center gap-2 self-start rounded-full border border-line px-4 py-2.5 text-xs font-semibold text-brand transition hover:border-brand/30 hover:bg-brand-tint"
                >
                  <MessageCircle className="size-3.5" aria-hidden="true" />
                  {t('request')}
                </a>
              </div>
            </Reveal>
          ))}
        </div>

        <p className="mt-6 text-xs text-ink-soft">{t('note')}</p>
      </Container>

      <CtaBanner title={t('title')} body={t('description')} />
    </>
  )
}
