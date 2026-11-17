import type { Metadata } from 'next'
import { NotebookPen } from 'lucide-react'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { PostCard } from '@/components/blog/PostCard'
import { BlogPagination } from '@/components/blog/Pagination'
import { Container } from '@/components/ui/Container'
import { CtaBanner } from '@/components/ui/CtaBanner'
import { PageHeader } from '@/components/ui/PageHeader'
import { Reveal } from '@/components/ui/Reveal'
import { BLOG_PAGE_SIZE, getPublishedPosts } from '@/lib/blog/queries'
import { absoluteUrl, pageSocial } from '@/lib/seo'

type Props = {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ page?: string }>
}

export const revalidate = 300

function pageNumber(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? '1', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'blog' })
  return {
    title: t('eyebrow'),
    description: t('pageDescription'),
    alternates: {
      canonical: `/${locale}/blog`,
      languages: { en: '/en/blog', ar: '/ar/blog', 'x-default': '/en/blog' },
    },
    ...pageSocial({ locale, path: '/blog', title: t('eyebrow'), description: t('pageDescription') }),
  }
}

export default async function BlogPage({ params, searchParams }: Props) {
  const { locale } = await params
  const { page: rawPage } = await searchParams
  setRequestLocale(locale)

  const page = pageNumber(rawPage)
  const [t, tn, { posts, totalPages }] = await Promise.all([
    getTranslations('blog'),
    getTranslations('nav'),
    getPublishedPosts({ locale, page, perPage: BLOG_PAGE_SIZE }),
  ])

  // Same trail as the visible breadcrumb, in structured data.
  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { name: tn('home'), url: absoluteUrl(`/${locale}`) },
      { name: t('eyebrow'), url: absoluteUrl(`/${locale}/blog`) },
    ].map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: item.url })),
  }

  return (
    <>
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd).replace(/</g, '\\u003c') }}
      />
      <PageHeader
        eyebrow={t('eyebrow')}
        title={t('title')}
        description={t('description')}
        breadcrumb={[{ label: tn('home'), href: '/' }, { label: t('eyebrow') }]}
      />

      <Container className="py-12 sm:py-16">
        {posts.length > 0 ? (
          <>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {posts.map((post, index) => (
                <Reveal key={post.slug} delay={index * 0.03} className="h-full">
                  <PostCard post={post} />
                </Reveal>
              ))}
            </div>
            <BlogPagination page={page} totalPages={totalPages} />
          </>
        ) : (
          <div className="rounded-card border border-line bg-surface p-10 text-center shadow-card">
            <NotebookPen className="mx-auto size-8 text-brand/50" aria-hidden="true" />
            <p className="mx-auto mt-4 max-w-sm text-sm leading-relaxed text-ink-soft">{t('noPostsYet')}</p>
          </div>
        )}
      </Container>

      <CtaBanner title={t('ctaTitle')} body={t('ctaBody')} />
    </>
  )
}
