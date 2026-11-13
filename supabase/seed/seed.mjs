/**
 * Phase 2 seed for Alpha Solutions (alpha-eg).
 * Usage:
 *   node --env-file=.env.local supabase/seed/seed.mjs
 *
 * Requires: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY in .env.local
 * Idempotent where practical (upserts by slug/key). Hero/faqs are replaced to keep ordering simple.
 */
import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'))
}

function extractTsArray(source, exportName) {
  // Extract `export const <name>: Type[] = [` ... `]` (or `= ...`) and eval as JS.
  const re = new RegExp(`export\\s+const\\s+${exportName}[^=]*=\\s*([\\s\\S]*?)\\n\\s*\\]\\s*(?:as const)?\\s*$`, 'm')
  // Try a more permissive match: from `export const name` up to the final `]` that closes the array.
  const start = source.indexOf(`export const ${exportName}`)
  if (start === -1) throw new Error(`Could not find export const ${exportName}`)
  const eq = source.indexOf('=', start)
  let i = eq + 1
  while (i < source.length && /\s/.test(source[i])) i++
  if (source[i] !== '[') throw new Error(`${exportName} is not an array literal`)
  // bracket matching
  let depth = 0
  let inStr = null
  let esc = false
  let end = -1
  for (; i < source.length; i++) {
    const ch = source[i]
    if (inStr) {
      if (esc) { esc = false; continue }
      if (ch === '\\\\') { esc = true; continue }
      if (ch === inStr) inStr = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue }
    if (ch === '[') depth++
    if (ch === ']') { depth--; if (depth === 0) { end = i + 1; break } }
  }
  if (end === -1) throw new Error(`Unbalanced array for ${exportName}`)
  const arrText = source.slice(eq + 1, end).trim().replace(/\s+as const\s*$/,'')
  return new Function(`return (${arrText})`)()
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment (.env.local).')
  console.error('Fill them in .env.local (do not paste secrets in chat), then run: npm run db:seed')
  process.exit(1)
}

const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

function ok(data, error, label) {
  if (error) throw new Error(`${label}: ${error.message}${error.details ? ` (${error.details})` : ''}`)
  return data
}

async function main() {
  console.log('Seeding Alpha Solutions...')

  const brandsJson = readJson('src/data/brands.json')
  const slidesJson = readJson('src/data/slides.json')
  const postsJson = readJson('src/data/posts.json')
  const faqsJson = readJson('src/data/faqs.json')
  const policiesJson = readJson('src/data/policies.json')

  const categoriesSrc = fs.readFileSync(path.join(ROOT, 'src/data/categories.ts'), 'utf8')
  const productsSrc = fs.readFileSync(path.join(ROOT, 'src/data/products.ts'), 'utf8')
  const categories = extractTsArray(categoriesSrc, 'categories')
  const products = extractTsArray(productsSrc, 'products')

  // 1) Brands (10)
  const brandRows = brandsJson.map((b, i) => ({
    slug: b.slug,
    name: { en: b.name, ar: b.name },
    logo_url: b.logoPath || null,
    sort_order: i,
    is_active: true,
  }))
  const { data: upBrands, error: eBrands } = await supabase.from('brands').upsert(brandRows, { onConflict: 'slug' }).select('id,slug')
  ok(upBrands, eBrands, 'brands')
  const brandIdBySlug = Object.fromEntries(upBrands.map((b) => [b.slug, b.id]))
  console.log(`  brands: ${upBrands.length}`)

  // 2) Categories: main first, then subcategories with parent_id
  const mainCats = categories.map((c, i) => ({
    parent_id: null,
    slug: c.slug,
    name: c.name,
    tagline: c.tagline || null,
    summary: c.summary || null,
    highlights: c.highlights || null,
    accent: c.accent || null,
    sort_order: i,
    is_active: true,
    seo: { en: { title: c.name?.en, description: c.tagline?.en }, ar: { title: c.name?.ar, description: c.tagline?.ar } },
  }))
  const { data: upMain, error: eMain } = await supabase.from('categories').upsert(mainCats, { onConflict: 'slug' }).select('id,slug')
  ok(upMain, eMain, 'main categories')
  const catIdBySlug = Object.fromEntries(upMain.map((c) => [c.slug, c.id]))

  const subRows = []
  for (const c of categories) {
    const parentId = catIdBySlug[c.slug]
    for (let j = 0; j < (c.subcategories || []).length; j++) {
      const s = c.subcategories[j]
      subRows.push({
        parent_id: parentId,
        slug: s.slug,
        name: s.name,
        sort_order: j,
        is_active: true,
      })
    }
  }
  if (subRows.length) {
    const { data: upSub, error: eSub } = await supabase.from('categories').upsert(subRows, { onConflict: 'slug' }).select('id,slug,parent_id')
    ok(upSub, eSub, 'subcategories')
    for (const s of upSub) catIdBySlug[s.slug] = s.id
    console.log(`  categories: ${upMain.length} main + ${upSub.length} sub`)
  } else {
    console.log(`  categories: ${upMain.length} main`)
  }

  // 3) Products
  const productRows = products.map((p, i) => {
    const categoryId = catIdBySlug[p.category]
    if (!categoryId) throw new Error(`Unknown category slug for product ${p.slug}: ${p.category}`)
    const subcategoryId = p.subcategory ? (catIdBySlug[p.subcategory] || null) : null
    const brandId = p.brand ? (brandIdBySlug[p.brand] || null) : null
    return {
      category_id: categoryId,
      subcategory_id: subcategoryId,
      brand_id: brandId,
      slug: p.slug,
      sku: `ALPHA-${String(i + 1).padStart(4, '0')}`,
      name: p.name,
      description: p.summary || null,
      summary: p.summary || null,
      price: p.price,
      discount_percent: p.discount || 0,
      stock: p.isSample ? 5 : 10 + (i % 20),
      specs: p.specs || [],
      images: (p.images || []).map((img) => (typeof img === 'string' ? img.replace(/^\/public/, '') : img)),
      is_featured: !!p.isFeatured,
      is_new: !!p.isNew,
      status: 'published',
      seo: { en: { title: p.name?.en, description: p.summary?.en }, ar: { title: p.name?.ar, description: p.summary?.ar } },
      rating_avg: p.rating || 0,
      rating_count: p.rating ? Math.max(1, Math.round((i % 7) + 1)) : 0,
    }
  })
  const { data: upProd, error: eProd } = await supabase.from('products').upsert(productRows, { onConflict: 'slug' }).select('id')
  ok(upProd, eProd, 'products')
  console.log(`  products: ${upProd.length}`)

  // 4) Hero slides (3) - replace for stable ordering
  const { error: eHeroDel } = await supabase.from('hero_slides').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  ok(null, eHeroDel, 'hero_slides delete')
  const heroRows = slidesJson.slice(0, 3).map((s, i) => ({
    title: s.title,
    subtitle: s.description || s.subtitle || null,
    cta_label: s.ctaLabel || s.primary?.label || null,
    cta_href: s.ctaHref || s.primary?.href || null,
    image_url: s.image || `/hero/slide-${i + 1}.jpg`,
    sort_order: i,
    is_active: true,
  }))
  const { data: upHero, error: eHero } = await supabase.from('hero_slides').insert(heroRows).select('id')
  ok(upHero, eHero, 'hero_slides')
  console.log(`  hero_slides: ${upHero.length}`)

  // 5) Blog posts (3)
  const blogRows = postsJson.slice(0, 3).map((p, i) => ({
    slug: p.slug,
    title: p.title,
    excerpt: p.excerpt || null,
    body: p.body || null,
    cover_image_url: p.image || p.coverImage || null,
    author_name: p.author || 'Alpha Solutions',
    status: 'published',
    published_at: p.date ? new Date(p.date).toISOString() : new Date(Date.now() - i * 86400000 * 10).toISOString(),
    seo: { en: { title: p.title?.en, description: p.excerpt?.en }, ar: { title: p.title?.ar, description: p.excerpt?.ar } },
  }))
  const { data: upBlog, error: eBlog } = await supabase.from('blog_posts').upsert(blogRows, { onConflict: 'slug' }).select('id')
  ok(upBlog, eBlog, 'blog_posts')
  console.log(`  blog_posts: ${upBlog.length}`)

  // 6) FAQs (5)
  const { error: eFaqDel } = await supabase.from('faqs').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  ok(null, eFaqDel, 'faqs delete')
  const faqRows = faqsJson.slice(0, 5).map((f, i) => ({
    question: f.question,
    answer: f.answer,
    category: f.category || null,
    sort_order: i,
    is_active: true,
  }))
  const { data: upFaq, error: eFaq } = await supabase.from('faqs').insert(faqRows).select('id')
  ok(upFaq, eFaq, 'faqs')
  console.log(`  faqs: ${upFaq.length}`)

  // 7) Settings
  const settings = [
    { key: 'contact', value: { phone: '01090665078', whatsapp: '01203361381', whatsapp_url: 'https://wa.me/201203361381', email: 'info@alpha-eg.com' } },
    { key: 'social', value: { facebook: '', instagram: '', linkedin: '', youtube: '' } },
    { key: 'branding', value: { logo: '/logo.png', primary: '#1A00A8', primary_dark: '#12007A', tint: '#EEEAFF' } },
    { key: 'site', value: { name: { en: 'Alpha Solutions', ar: 'ألفا سوليوشنز' }, locales: ['en', 'ar'] } },
  ]
  const { data: upSet, error: eSet } = await supabase.from('settings').upsert(settings, { onConflict: 'key' }).select('key')
  ok(upSet, eSet, 'settings')
  console.log(`  settings: ${upSet.length}`)

  // 8) Pages (legal + about)
  const pageRows = [
    {
      slug: 'about',
      title: { en: 'About Alpha Solutions', ar: 'عن ألفا سوليوشنز' },
      body: { en: 'Alpha Solutions supplies security and technology equipment in Egypt. (Seed placeholder — edit in admin.)', ar: 'ألفا سوليوشنز تورّد معدات الأمن والتقنية في مصر. (محتوى تجريبي — عدّله من لوحة الإدارة.)' },
      status: 'published',
      seo: { en: { title: 'About Us' }, ar: { title: 'من نحن' } },
    },
    ...policiesJson.map((p) => ({
      slug: p.slug,
      title: p.title,
      body: p.sections ? { sections: p.sections, description: p.description || null } : (p.body || p.content || { en: '', ar: '' }),
      status: 'published',
      seo: { en: { title: p.title?.en }, ar: { title: p.title?.ar } },
    })),
  ]
  const { data: upPages, error: ePages } = await supabase.from('pages').upsert(pageRows, { onConflict: 'slug' }).select('slug')
  ok(upPages, ePages, 'pages')
  console.log(`  pages: ${upPages.length}`)

  console.log('Seed completed successfully.')
}

main().catch((err) => {
  console.error('Seed failed:', err?.message || err)
  process.exit(1)
})
