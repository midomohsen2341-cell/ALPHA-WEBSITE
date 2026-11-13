import { redirect } from 'next/navigation'

type Props = { params: Promise<{ locale: string }> }

export default async function CategoriesPage({ params }: Props) {
  const { locale } = await params
  redirect(`/${locale}/products`)
}

export function generateStaticParams() {
  return []
}
