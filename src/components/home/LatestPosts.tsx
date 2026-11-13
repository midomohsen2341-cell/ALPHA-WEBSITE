import { getLocale, getTranslations } from 'next-intl/server'
import { PostCard } from '@/components/blog/PostCard'
import { Container } from '@/components/ui/Container'
import { Reveal } from '@/components/ui/Reveal'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { Link } from '@/i18n/navigation'
import { getLatestPosts } from '@/lib/data'

export async function LatestPosts() {
  const locale = await getLocale()
  const t = await getTranslations('blog')
  const ta = await getTranslations('actions')
  const posts = await getLatestPosts(3)

  if (posts.length === 0) return null

  return (
    <section className="bg-muted/60 py-16 sm:py-20">
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading
            eyebrow={t('latestEyebrow')}
            title={t('latestTitle')}
            description={t('latestDescription')}
          />
          <Link
            href="/blog"
            className="inline-flex items-center gap-2 text-sm font-semibold text-brand transition hover:text-brand-dark"
          >
            {ta('seeAll')}
            <span className="sr-only">{locale === 'ar' ? 'المقالات' : 'articles'}</span>
          </Link>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {posts.map((post, index) => (
            <Reveal key={post.slug} delay={index * 0.04} className="h-full">
              <PostCard post={post} />
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  )
}
