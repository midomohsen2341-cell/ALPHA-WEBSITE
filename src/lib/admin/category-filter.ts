/**
 * Category filtering for the dashboard catalogue list.
 *
 * Categories form a two-level tree: a main category (`parent_id === null`) and
 * its subcategories. A product stores the main category in `category_id` and,
 * when it has one, the subcategory in `subcategory_id`.
 *
 * Selecting a main category therefore has to include everything filed under its
 * subcategories, while selecting a subcategory matches that subcategory alone.
 * These functions are pure so the rule is testable without a database.
 */

export type CategoryNode = {
  id: string
  slug: string
  name: { en: string; ar: string } | string
  parent_id: string | null
  is_active: boolean
}

export type CategoryFilterPlan =
  | { kind: 'all' }
  | { kind: 'main'; id: string; ids: string[] }
  | { kind: 'sub'; id: string }

export type ProductCategoryRef = {
  category_id: string | null
  subcategory_id: string | null
}

/** Ids of the subcategories that belong to `mainId`, in catalogue order. */
export function subcategoryIds(categories: CategoryNode[], mainId: string): string[] {
  return categories.filter((category) => category.parent_id === mainId).map((category) => category.id)
}

/**
 * Turns the `?category=` value into a filter plan.
 *
 * An empty or unknown id means "all", so a stale bookmark can never send a
 * non-uuid string to Postgres (which would fail with `invalid input syntax`).
 */
export function planCategoryFilter(
  selected: string | null | undefined,
  categories: CategoryNode[],
): CategoryFilterPlan {
  const id = (selected ?? '').trim()
  if (!id) return { kind: 'all' }
  const node = categories.find((category) => category.id === id)
  if (!node) return { kind: 'all' }
  if (node.parent_id) return { kind: 'sub', id: node.id }
  return { kind: 'main', id: node.id, ids: [node.id, ...subcategoryIds(categories, node.id)] }
}

/** In-memory form of the plan, used for the dropdown counts and the tests. */
export function productMatchesFilter(product: ProductCategoryRef, plan: CategoryFilterPlan): boolean {
  if (plan.kind === 'all') return true
  if (plan.kind === 'sub') return product.subcategory_id === plan.id
  if (product.category_id === plan.id) return true
  return product.subcategory_id !== null && plan.ids.includes(product.subcategory_id)
}

/**
 * Products per category id. A main category counts everything in its
 * subcategories; a subcategory counts only itself.
 */
export function categoryCounts(
  products: ProductCategoryRef[],
  categories: CategoryNode[],
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const category of categories) {
    const plan = planCategoryFilter(category.id, categories)
    counts.set(category.id, products.filter((product) => productMatchesFilter(product, plan)).length)
  }
  return counts
}

export type CategoryChoice = {
  id: string
  label: string
  /** 0 for a main category, 1 for a subcategory shown under it. */
  depth: 0 | 1
  count: number
}

function categoryName(category: CategoryNode, locale: 'en' | 'ar'): string {
  if (typeof category.name === 'string') return category.name
  return category.name?.[locale] || category.name?.en || category.slug
}

/**
 * Flat, ordered list for the filter `<select>`: each main category followed by
 * its subcategories, so the option can be indented by its `depth`.
 */
export function categoryChoices(
  categories: CategoryNode[],
  counts: Map<string, number>,
  locale: 'en' | 'ar',
): CategoryChoice[] {
  const choices: CategoryChoice[] = []
  for (const main of categories.filter((category) => !category.parent_id)) {
    choices.push({ id: main.id, label: categoryName(main, locale), depth: 0, count: counts.get(main.id) ?? 0 })
    for (const sub of categories.filter((category) => category.parent_id === main.id)) {
      choices.push({ id: sub.id, label: categoryName(sub, locale), depth: 1, count: counts.get(sub.id) ?? 0 })
    }
  }
  return choices
}
