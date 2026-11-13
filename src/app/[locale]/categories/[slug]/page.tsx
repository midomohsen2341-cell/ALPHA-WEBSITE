import { redirect } from 'next/navigation'

type Props = { params: Promise<{ locale: string; slug: string }> }

export default async function CategoryPage({ params }: Props) {
  const { locale, slug } = await params
  redirect(`/${locale}/products?category=${slug}`)
}

export function generateStaticParams() {
  return []
}
