import { redirect } from 'next/navigation'

/** Public page: no per-request state, so it can be served from ISR. */
export const revalidate = 300

type Props = { params: Promise<{ locale: string }> }

export default async function CategoriesPage({ params }: Props) {
  const { locale } = await params
  redirect(`/${locale}/products`)
}

export function generateStaticParams() {
  return []
}
