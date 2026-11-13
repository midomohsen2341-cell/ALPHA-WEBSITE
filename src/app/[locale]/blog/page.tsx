import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { PostCard } from '@/components/blog/PostCard'
import { Container } from '@/components/ui/Container'
import { CtaBanner } from '@/components/ui/CtaBanner'
import { PageHeader } from '@/components/ui/PageHeader'
import { Reveal } from '@/components/ui/Reveal'
import { getPosts } from '@/lib/data'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'blog' })
  return { title: t('eyebrow'), description: t('pageDescription') }
}

export default async function BlogPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)

  const [t, tn, posts] = await Promise.all([
    getTranslations('blog'),
    getTranslations('nav'),
    getPosts(),
  ])

  return (
    <>
      <PageHeader
        eyebrow={t('eyebrow')}
        title={t('title')}
        description={t('description')}
        breadcrumb={[{ label: tn('home'), href: '/' }, { label: t('eyebrow') }]}
      />

      <Container className="py-12 sm:py-16">
        {posts.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {posts.map((post, index) => (
              <Reveal key={post.slug} delay={index * 0.03} className="h-full">
                <PostCard post={post} />
              </Reveal>
            ))}
          </div>
        ) : (
          <p className="rounded-card border border-dashed border-line bg-muted/60 p-10 text-center text-sm text-ink-soft">
            {t('empty')}
          </p>
        )}
      </Container>

      <CtaBanner title={t('ctaTitle')} body={t('ctaBody')} />
    </>
  )
}
