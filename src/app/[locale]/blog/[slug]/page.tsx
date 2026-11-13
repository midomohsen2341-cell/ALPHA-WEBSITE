import type { Metadata } from 'next'
import { ArrowLeft } from 'lucide-react'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { CtaBanner } from '@/components/ui/CtaBanner'
import { PageHeader } from '@/components/ui/PageHeader'
import { Link } from '@/i18n/navigation'
import { pick } from '@/lib/catalog'
import { formatDate } from '@/lib/content'
import { getPost, getPosts } from '@/lib/data'

type Props = { params: Promise<{ locale: string; slug: string }> }

export async function generateStaticParams() {
  const posts = await getPosts()
  return posts.map((post) => ({ slug: post.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params
  const post = await getPost(slug)
  if (!post) return {}

  return {
    title: pick(post.title, locale),
    description: pick(post.excerpt, locale),
  }
}

export default async function PostPage({ params }: Props) {
  const { locale, slug } = await params
  setRequestLocale(locale)

  const post = await getPost(slug)
  if (!post) notFound()

  const t = await getTranslations('blog')
  const tn = await getTranslations('nav')
  const paragraphs = locale === 'ar' ? post.body.ar : post.body.en

  return (
    <>
      <PageHeader
        eyebrow={pick(post.category, locale)}
        title={pick(post.title, locale)}
        description={pick(post.excerpt, locale)}
        breadcrumb={[
          { label: tn('home'), href: '/' },
          { label: t('eyebrow'), href: '/blog' },
          { label: pick(post.title, locale) },
        ]}
      />

      <Container className="py-12 sm:py-16">
        <article className="mx-auto max-w-3xl">
          <div className="flex flex-wrap items-center gap-3 text-xs text-ink-soft">
            <time dateTime={post.date}>{formatDate(post.date, locale)}</time>
            <span aria-hidden="true">·</span>
            <span>{t('readingTime', { minutes: post.readingMinutes })}</span>
          </div>

          <div className="mt-8 space-y-5 text-[15px] leading-8 text-ink-soft">
            {paragraphs.map((paragraph) => (
              <p key={paragraph.slice(0, 40)}>{paragraph}</p>
            ))}
          </div>

          <Link
            href="/blog"
            className="mt-10 inline-flex items-center gap-2 text-sm font-semibold text-brand transition hover:text-brand-dark"
          >
            <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
            {t('all')}
          </Link>
        </article>
      </Container>

      <CtaBanner title={t('ctaTitle')} body={t('ctaBody')} />
    </>
  )
}
