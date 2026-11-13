// Image report runner for Alpha Solutions.
// Reads src/data/image-manifest.json and prints a table of missing images
// grouped by: brands, categories (main only), hero, products.

const fs = require('fs')
const path = require('path')

const WORKSPACE = process.cwd()
const MANIFEST_PATH = path.join(WORKSPACE, 'src/data', 'image-manifest.json')

if (!fs.existsSync(MANIFEST_PATH)) {
  console.error('❌ Manifest not found. Run `npm run images:scan` first.')
  process.exit(1)
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8'))

function reportBrands (items) {
  console.log('\nBrand logos:')
  items.forEach(item => {
    if (item.imageExists) {
      console.log(`  ✓ ${item.slug}  (${item.imagePath})`)
    } else {
      console.log(`  ✗ ${item.slug} — MISSING: ${item.imagePath}`)
    }
  })
}

function reportCategories (items) {
  console.log('\nCategory illustrations (main categories only — 10 expected):')
  items.forEach(item => {
    if (item.imageExists) {
      console.log(`  ✓ ${item.slug}  (${item.imagePath})`)
    } else {
      console.log(`  ✗ ${item.slug} — MISSING: ${item.imagePath}`)
    }
  })
}

function reportHero (items) {
  console.log('\nHero carousel slides:')
  items.forEach(item => {
    if (item.imageExists) {
      console.log(`  ✓ ${item.label}  (${item.imagePath})`)
    } else {
      console.log(`  ✗ ${item.label} — MISSING: ${item.imagePath}`)
    }
  })
}

function reportProducts (items) {
  console.log('\nProduct images:')
  items.forEach(item => {
    const total = item.images?.length || 0
    const missing = item.images?.filter(x => !x.exists).length || 0
    const exist = total - missing
    if (missing > 0) {
      console.log(`  ${item.slug}: ${exist}/${total} exist, ${missing} missing`)
      const firstMissing = item.images?.find(x => !x.exists)
      if (firstMissing) {
        console.log(`      example missing: ${firstMissing.path}`)
      }
    } else if (total > 0) {
      console.log(`  ${item.slug}: all ${total} exist ✓`)
    } else {
      console.log(`  ${item.slug}: no images listed`)
    }
  })
}

function summary () {
  const brands = manifest.brands || []
  const categories = manifest.categories || []
  const hero = manifest.hero || []
  const products = manifest.products || []

  const brandExist = brands.filter(b => b.imageExists).length
  const catExist = categories.filter(c => c.imageExists).length
  const heroExist = hero.filter(h => h.imageExists).length
  const prodTotal = products.reduce((n, p) => n + (p.images?.length || 0), 0)
  const prodExist = products.reduce((n, p) => n + (p.images?.filter(x => x.exists).length || 0), 0)

  console.log('\n=== Totals ===')
  console.log(`  Brand logos:      ${brands.length} total, ${brandExist} exist, ${brands.length - brandExist} missing`)
  console.log(`  Category images:  ${categories.length} total, ${catExist} exist, ${categories.length - catExist} missing`)
  console.log(`  Hero slides:      ${hero.length} total, ${heroExist} exist, ${hero.length - heroExist} missing (3 expected)`)
  console.log(`  Product images:   ${prodTotal} total, ${prodExist} exist, ${prodTotal - prodExist} missing`)
  console.log(`  ${brands.length + categories.length + hero.length + prodTotal} total files, ${brandExist + catExist + heroExist + prodExist} exist, ${(brands.length - brandExist) + (categories.length - catExist) + (hero.length - heroExist) + (prodTotal - prodExist)} missing`)
}

console.log('=== Alpha Solutions Image Report ===')
console.log(`Manifest: ${MANIFEST_PATH}\n`)

reportBrands(manifest.brands || [])
reportCategories(manifest.categories || [])
reportHero(manifest.hero || [])
reportProducts(manifest.products || [])

summary()

console.log('\n=== Done ===')