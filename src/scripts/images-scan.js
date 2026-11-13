// Image manifest scanner for Alpha Solutions.
// Runs via `npm run images:scan` to produce src/data/image-manifest.json

const fs = require('fs')
const path = require('path')

const WORKSPACE = process.cwd()
const PUBLIC = path.join(WORKSPACE, 'public')

/** Check if a file exists without throwing. */
function exists (filePath) {
  try {
    fs.accessSync(filePath)
    return true
  } catch {
    return false
  }
}

// Categories: only the 10 MAIN categories get an illustration.
// Sub-category slugs (like wifi-cameras, routers etc.) are structural only
// and do NOT get their own image entry.
function scanCategories () {
  const cats = []
  const catsData = path.join(WORKSPACE, 'src/data/categories.ts')
  if (fs.existsSync(catsData)) {
    const content = fs.readFileSync(catsData, 'utf-8')
    // Main-category entries start at column 0 with 4-space indent:
    //   {
    //     slug: 'surveillance',
    // Sub-category entries are deeper (12-space indent) and live inside
    // the subcategories array, so we skip them.
    const slugRegex = /^(\s{4})slug\s*:\s*'([^']+)'/gm
    let match
    while ((match = slugRegex.exec(content)) !== null) {
      const slug = match[2]
      const imagePath = path.join(PUBLIC, 'categories', slug + '.jpg')
      cats.push({
        slug,
        imageExists: exists(imagePath),
        imagePath: '/public/categories/' + slug + '.jpg',
      })
    }
  }
  return cats
}

// Products use: slug: 'name' format (single quotes around value)
// e.g. slug: 'wifi-dome-camera-4mp'
function scanProducts () {
  const products = []
  const productsData = path.join(WORKSPACE, 'src/data/products.ts')
  if (fs.existsSync(productsData)) {
    const content = fs.readFileSync(productsData, 'utf-8')
    // Extract slugs: slug: 'product-name'
    const slugRegex = /slug\s*:\s*'([^']+)'/g
    let match
    const scannedSlugs = new Set()
    while ((match = slugRegex.exec(content)) !== null) {
      const slug = match[1]
      if (scannedSlugs.has(slug)) continue
      scannedSlugs.add(slug)

      // Look for /public/products/${slug}/1.jpg etc patterns in the source
      const imgRegex = new RegExp('/public/products/' + slug + '/[0-9]\\.jpg', 'g')
      const imgMatches = content.match(imgRegex) || []
      const imagePaths = []
      for (const img of imgMatches) {
        imagePaths.push(img)
      }
      // If no images found in source, add 3 placeholder entries
      if (imagePaths.length === 0) {
        for (let i = 1; i <= 3; i++) {
          imagePaths.push('/public/products/' + slug + '/' + i + '.jpg')
        }
      }

      products.push({
        slug,
        name: { en: slug, ar: slug },
        images: imagePaths.map(p => ({ path: p, exists: exists(p) }))
      })
    }
  }
  return products
}

// Brand logos: {slug}.svg or {slug}.png under /public/brands/
function scanBrands () {
  const brands = []
  const brandsPath = path.join(PUBLIC, 'brands')
  if (!fs.existsSync(brandsPath)) return brands
  for (const file of fs.readdirSync(brandsPath)) {
    const name = file.replace(/\..*/, '')
    const ext = path.extname(file).toLowerCase()
    if (ext === '.svg' || ext === '.png') {
      brands.push({
        slug: name,
        imageExists: true,
        imagePath: '/public/brands/' + file,
      })
    }
  }
  // Also check the 10 known brand slugs that don't have files yet
  const knownSlugs = ['ezviz', 'hikvision', 'zkteco', 'commax', 'cyber', 'syble', 'datalogic', 'xprinter', 'rongta', 'tp-link']
  for (const slug of knownSlugs) {
    if (!brands.find(b => b.slug === slug)) {
      brands.push({
        slug,
        imageExists: false,
        imagePath: `/public/brands/${slug}.svg`,
      })
    }
  }
  return brands.sort((a, b) => a.slug.localeCompare(b.slug))
}

// Hero carousel: always track 3 expected slides under /public/hero/ (Phase 1.8).
function scanHero () {
  const hero = []
  const heroPath = path.join(PUBLIC, 'hero')
  for (let i = 1; i <= 3; i++) {
    const file = `slide-${i}.jpg`
    const filePath = path.join(heroPath, file)
    hero.push({
      label: `slide-${i}`,
      imageExists: exists(filePath),
      imagePath: '/public/hero/' + file,
    })
  }
  return hero
}

function main () {
  const categories = scanCategories()
  const brands = scanBrands()
  const hero = scanHero()
  const products = scanProducts()

  const manifest = { brands, categories, hero, products }

  const outPath = path.join(WORKSPACE, 'src/data', 'image-manifest.json')
  fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2))

  const catExist = categories.filter(c => c.imageExists).length
  const brandExist = brands.filter(b => b.imageExists).length
  const heroExist = hero.filter(h => h.imageExists).length
  const prodTotal = products.reduce((n, p) => n + (p.images?.length || 0), 0)
  const prodExist = products.reduce((n, p) => n + (p.images?.filter(x => x.exists).length || 0), 0)

  console.log('✅ Image manifest written to ' + outPath)
  console.log('   Brands:    ' + brands.length + ' (' + brandExist + ' exist)')
  console.log('   Categories:' + categories.length + ' (' + catExist + ' exist)')
  console.log('   Hero:      ' + hero.length + ' (' + heroExist + ' exist)')
  console.log('   Products:  ' + products.length + ' products, ' + prodTotal + ' images (' + prodExist + ' exist)')
}

main()