import type { Metadata } from 'next'
import { ArrowLeft, UserRound } from 'lucide-react'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { CoverImage, resolveCover } from '@/components/blog/CoverImage'
import { PostBody } from '@/components/blog/PostBody'
import { PostCard } from '@/components/blog/PostCard'
import { ShareRow } from '@/components/blog/ShareRow'
import { Container } from '@/components/ui/Container'
import { CtaBanner } from '@/components/ui/CtaBanner'
import { Reveal } from '@/components/ui/Reveal'
import { Link } from '@/i18n/navigation'
import { formatBlogDate } from '@/lib/blog/utils'
import { getPostBySlug, getPublishedSlugs, getRelatedPosts } from '@/lib/blog/queries'
import { absoluteUrl } from '@/lib/seo'

type Props = { params: Promise<{ locale: string; slug: string }> }

export const revalidate = 300

export async function generateStaticParams() {
  const slugs = await getPublishedSlugs()
  return slugs.map((slug) => ({ slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params
  const post = await getPostBySlug(slug, locale)
  if (!post) return {}
  const t = await getTranslations({ locale, namespace: 'blog' })
  const cover = resolveCover(post.slug, post.coverImageUrl)

  return {
    title: t('metaTitle', { title: post.title }),
    description: post.excerpt || t('metaDescription'),
    alternates: {
      canonical: `/${locale}/blog/${post.slug}`,
      languages: { en: `/en/blog/${post.slug}`, ar: `/ar/blog/${post.slug}`, 'x-default': `/en/blog/${post.slug}` },
    },
    openGraph: {
      type: 'article',
      title: post.title,
      description: post.excerpt || t('metaDescription'),
      url: `/${locale}/blog/${post.slug}`,
      locale: locale === 'ar' ? 'ar_EG' : 'en_US',
      publishedTime: post.publishedAt || undefined,
      // Only a real cover is advertised; the decorative placeholder is not a photo.
      images: cover.placeholder ? ['/opengraph-image.png'] : [absoluteUrl(cover.src)],
    },
  }
}

export default async function PostPage({ params }: Props) {
  const { locale, slug } = await params
  setRequestLocale(locale)

  const post = await getPostBySlug(slug, locale)
  if (!post) notFound()

  const [t, tn, related] = await Promise.all([
    getTranslations('blog'),
    getTranslations('nav'),
    getRelatedPosts(post.slug, post.category, locale, 3),
  ])

  const postUrl = absoluteUrl(`/${locale}/blog/${post.slug}`)
  const cover = resolveCover(post.slug, post.coverImageUrl)

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    name: post.title,
    url: postUrl,
    mainEntityOfPage: { '@type': 'WebPage', '@id': postUrl },
    datePublished: post.publishedAt || undefined,
    dateModified: post.publishedAt || undefined,
    ...(post.excerpt ? { description: post.excerpt } : {}),
    ...(post.authorName ? { author: { '@type': 'Person', name: post.authorName } } : {}),
    ...(post.category ? { articleSection: post.category } : {}),
    ...(post.tags.length ? { keywords: post.tags.join(', ') } : {}),
    ...(!cover.placeholder ? { image: [absoluteUrl(cover.src)] } : {}),
    inLanguage: locale === 'ar' ? 'ar-EG' : 'en',
  }

  // Home -> Blog -> this article, matching the visible back-link trail.
  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { name: tn('home'), url: absoluteUrl(`/${locale}`) },
      { name: t('eyebrow'), url: absoluteUrl(`/${locale}/blog`) },
      { name: post.title, url: postUrl },
    ].map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: item.url })),
  }

  return (
    <>
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd).replace(/</g, '\\u003c') }}
      />

      <Container className="py-10 sm:py-14">
        <Link
          href="/blog"
          className="inline-flex items-center gap-2 text-xs font-semibold text-ink-soft transition hover:text-brand"
        >
          <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
          {t('all')}
        </Link>

        <article className="mx-auto mt-6 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-soft">
            {post.category ? (
              <span className="rounded-full bg-brand-tint px-2.5 py-0.5 font-semibold text-brand">{post.category}</span>
            ) : null}
            <time dateTime={post.publishedAt}>{t('publishedOn', { date: formatBlogDate(post.publishedAt, locale) })}</time>
            <span aria-hidden="true">·</span>
            <span>{t('readingTime', { minutes: post.readingMinutes })}</span>
          </div>

          <h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight text-ink sm:text-4xl">{post.title}</h1>
          {post.excerpt ? <p className="mt-4 text-base leading-relaxed text-ink-soft">{post.excerpt}</p> : null}

          {post.authorName ? (
            <p className="mt-5 inline-flex items-center gap-2 text-xs font-medium text-ink-soft">
              <UserRound className="size-4" aria-hidden="true" />
              <span>
                {t('author')}: <span className="font-semibold text-ink">{post.authorName}</span>
              </span>
            </p>
          ) : null}
        </article>

        <div className="mx-auto mt-8 max-w-4xl overflow-hidden rounded-card border border-line bg-muted">
          <CoverImage
            slug={post.slug}
            coverImageUrl={post.coverImageUrl}
            title={post.title}
            priority
            sizes="(max-width: 1024px) 100vw, 900px"
            className="aspect-[16/9] w-full object-cover sm:aspect-auto sm:h-[380px]"
          />
        </div>

        <article className="mx-auto mt-10 max-w-3xl">
          <PostBody markdown={post.body} />

          {post.tags.length > 0 ? (
            <div className="mt-10 border-t border-line pt-6">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{t('tags')}</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {post.tags.map((tag) => (
                  <li key={tag}>
                    <Link
                      href={`/blog?tag=${encodeURIComponent(tag)}`}
                      className="inline-flex rounded-full bg-brand-tint px-3 py-1 text-xs font-semibold text-brand transition hover:bg-brand-fill hover:text-white"
                    >
                      {tag}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-10 border-t border-line pt-6">
            <h2 className="sr-only">{t('shareWhatsapp')}</h2>
            <ShareRow url={postUrl} title={post.title} />
          </div>
        </article>

        {related.length > 0 ? (
          <section aria-labelledby="related-posts" className="mx-auto mt-16 max-w-5xl">
            <h2 id="related-posts" className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
              {t('relatedPosts')}
            </h2>
            <div className="mt-6 grid gap-5 md:grid-cols-3">
              {related.map((item, index) => (
                <Reveal key={item.slug} delay={index * 0.04} className="h-full">
                  <PostCard post={item} />
                </Reveal>
              ))}
            </div>
          </section>
        ) : null}

        <div className="mx-auto mt-14 max-w-3xl">
          <Link href="/blog" className="inline-flex items-center gap-2 text-sm font-semibold text-brand transition hover:text-brand-dark">
            <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
            {tn('blog')}
          </Link>
        </div>
      </Container>

      <CtaBanner title={t('ctaTitle')} body={t('ctaBody')} />
    </>
  )
}
