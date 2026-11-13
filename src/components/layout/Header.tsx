import { HeaderClient } from '@/components/layout/HeaderClient'
import { getCategories, getSearchIndex } from '@/lib/data'

/** Server wrapper: loads the nav categories and the search index once. */
export async function Header() {
  const [categories, searchItems] = await Promise.all([getCategories(), getSearchIndex()])

  return (
    <HeaderClient
      categories={categories.map(({ slug, name }) => ({ slug, name }))}
      searchItems={searchItems}
    />
  )
}
