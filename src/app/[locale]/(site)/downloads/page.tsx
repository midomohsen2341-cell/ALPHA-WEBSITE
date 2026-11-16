import type { Metadata } from 'next'
import { Download, FileArchive, FileText, FolderOpen, MessageCircle } from 'lucide-react'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { CtaBanner } from '@/components/ui/CtaBanner'
import { PageHeader } from '@/components/ui/PageHeader'
import { Reveal } from '@/components/ui/Reveal'
import { getDownloads, formatFileSize } from '@/lib/downloads/queries'
import { whatsappLink } from '@/lib/site'

/** Public page: no per-request state, so it can be served from ISR. */
export const revalidate = 300

type Props = { params: Promise<{ locale: string }> }
type RequestItem = { title: string; description: string }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'downloads' })
  return {
    title: t('eyebrow'),
    description: t('pageDescription'),
    alternates: {
      canonical: `/${locale}/downloads`,
      languages: { en: '/en/downloads', ar: '/ar/downloads', 'x-default': '/en/downloads' },
    },
    openGraph: {
      type: 'website',
      title: t('title'),
      description: t('pageDescription'),
      url: `/${locale}/downloads`,
      locale: locale === 'ar' ? 'ar_EG' : 'en_US',
      images: ['/opengraph-image.png'],
    },
  }
}

export default async function DownloadsPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)

  const [t, ta, tn, files] = await Promise.all([
    getTranslations('downloads'),
    getTranslations('actions'),
    getTranslations('nav'),
    getDownloads(locale),
  ])
  const requests = t.raw('items') as RequestItem[]

  return (
    <>
      <PageHeader
        eyebrow={t('eyebrow')}
        title={t('title')}
        description={t('description')}
        breadcrumb={[{ label: tn('home'), href: '/' }, { label: t('eyebrow') }]}
      />

      <Container className="py-12 sm:py-16">
        <section aria-labelledby="downloads-files">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="downloads-files" className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
                {t('filesTitle')}
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">{t('filesDescription')}</p>
            </div>
            {files.length > 0 ? (
              <span className="rounded-full bg-brand-tint px-3 py-1 text-xs font-semibold text-brand">
                {t('filesCount', { count: files.length })}
              </span>
            ) : null}
          </div>

          {files.length === 0 ? (
            <div className="mt-6 rounded-card border border-line bg-surface p-8 text-center shadow-card">
              <FolderOpen className="mx-auto size-8 text-brand/50" aria-hidden="true" />
              <h3 className="mt-3 text-sm font-semibold text-ink">{t('emptyTitle')}</h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-soft">{t('emptyBody')}</p>
            </div>
          ) : (
            <ul className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {files.map((file) => {
                const size = formatFileSize(file.fileSizeBytes)
                const Icon = file.fileType === 'zip' ? FileArchive : FileText
                const meta = [file.fileType?.toUpperCase(), size].filter(Boolean).join(' · ')
                return (
                  <li key={file.id} className="flex h-full flex-col rounded-card border border-line bg-surface p-6 shadow-card">
                      <span className="grid size-11 place-items-center rounded-2xl bg-brand-tint text-brand">
                        <Icon className="size-5" strokeWidth={1.6} aria-hidden="true" />
                      </span>
                      <h3 className="mt-4 text-sm font-semibold text-ink">{file.title}</h3>
                      {file.description ? (
                        <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{file.description}</p>
                      ) : null}
                      {meta ? (
                        <p dir="ltr" className="mt-3 text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                          {meta}
                        </p>
                      ) : null}

                      <div className="mt-auto pt-5">
                        {file.fileUrl ? (
                          <a
                            // Counting redirect: reads the file URL server-side and
                            // records one download per visitor, then redirects.
                            href={`/api/downloads/${file.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 rounded-full bg-brand-fill px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-fill-hover"
                          >
                            <Download className="size-3.5" aria-hidden="true" />
                            {t('download')}
                          </a>
                        ) : (
                          <a
                            href={whatsappLink(file.title)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2.5 text-xs font-semibold text-brand transition hover:border-brand/30 hover:bg-brand-tint"
                          >
                            <MessageCircle className="size-3.5" aria-hidden="true" />
                            {t('request')}
                          </a>
                        )}
                      </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="downloads-request" className="mt-14">
          <h2 id="downloads-request" className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
            {t('requestTitle')}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">{t('requestDescription')}</p>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {requests.map((item, index) => (
              <Reveal key={item.title} delay={index * 0.04} className="h-full">
                <div className="flex h-full flex-col rounded-card border border-line bg-surface p-6 shadow-card">
                  <span className="grid size-11 place-items-center rounded-2xl bg-brand-tint text-brand">
                    <FileText className="size-5" strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-sm font-semibold text-ink">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{item.description}</p>
                  <a
                    href={whatsappLink(
                      locale === 'ar' ? `مرحبًا، عايز ${item.title} من ألفا سوليوشنز.` : `Hello, I would like the ${item.title} from Alpha Solutions.`,
                    )}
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
        </section>

        <p className="mt-6 text-xs text-ink-soft">{t('note')}</p>

        <div className="mt-8">
          <a
            href={whatsappLink(locale === 'ar' ? 'مرحبًا، محتاج مساعدة في مستند فني.' : 'Hello, I need help with a technical document.')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-sm font-semibold text-brand transition hover:text-brand-dark"
          >
            <MessageCircle className="size-4" aria-hidden="true" />
            {ta('whatsapp')}
          </a>
        </div>
      </Container>

      <CtaBanner title={t('title')} body={t('description')} />
    </>
  )
}
