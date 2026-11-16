import { HeaderClient } from '@/components/layout/HeaderClient'
import { getFreeShippingThreshold } from '@/lib/commerce/settings'
import { getCategories, getSearchIndex } from '@/lib/data'

/** Server wrapper: loads the nav categories, the search index and the free-shipping threshold. */
export async function Header() {
  const [categories, searchItems, freeShippingThreshold] = await Promise.all([
    getCategories(),
    getSearchIndex(),
    getFreeShippingThreshold(),
  ])

  return (
    <HeaderClient
      categories={categories.map(({ slug, name }) => ({ slug, name }))}
      searchItems={searchItems}
      freeShippingThreshold={freeShippingThreshold}
    />
  )
}
