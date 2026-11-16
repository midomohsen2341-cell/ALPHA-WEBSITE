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

const IMAGE_EXTENSIONS = ['.svg', '.png', '.jpg', '.jpeg', '.webp']

/**
 * Source data stores web paths (`/public/products/x/1.jpg`, sometimes
 * `/products/x/1.jpg`), but on disk those files live under `public/`. Passing
 * the web path straight to `fs` resolves it against the working directory and
 * reports every image as missing, so strip the web prefix first.
 */
function webToDisk (webPath) {
  const rel = String(webPath).replace(/^\/+/, '').replace(/^public\//i, '')
  return path.join(PUBLIC, ...rel.split('/').filter(Boolean))
}

/**
 * Resolves a recorded image path to the file on disk, trying the other
 * supported extensions when the recorded one is absent (e.g. `1.png` while the
 * source still says `1.jpg`). Returns the path that was found so the manifest
 * only advertises real files.
 */
function findImage (webPath) {
  if (exists(webToDisk(webPath))) return { path: webPath, exists: true }
  const base = String(webPath).replace(/\.[a-z0-9]+$/i, '')
  for (const ext of IMAGE_EXTENSIONS) {
    if (exists(webToDisk(base + ext))) return { path: base + ext, exists: true }
  }
  return { path: webPath, exists: false }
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
      const found = findImage('/public/categories/' + slug + '.jpg')
      cats.push({
        slug,
        imageExists: found.exists,
        imagePath: found.exists ? found.path : '/public/categories/' + slug + '.(png|jpg|webp|svg)',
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

      // Look for the image paths recorded for this product, whatever the
      // extension (jpg/jpeg/png/webp/svg) and with or without the /public prefix.
      const imgRegex = new RegExp('/products/' + slug + '/[0-9]+\\.(?:jpe?g|png|webp|svg)', 'g')
      const imgMatches = Array.from(new Set(content.match(imgRegex) || []))
      const imagePaths = imgMatches.map((img) => (img.startsWith('/public/') ? img : '/public' + img))
      // If no images found in source, add 3 expected entries
      if (imagePaths.length === 0) {
        for (let i = 1; i <= 3; i++) {
          imagePaths.push('/public/products/' + slug + '/' + i + '.jpg')
        }
      }

      products.push({
        slug,
        name: { en: slug, ar: slug },
        images: imagePaths.map((p) => {
          const found = findImage(p)
          return { path: found.path, exists: found.exists }
        }),
      })
    }
  }
  return products
}

// Brand logos: any of {slug}.svg/.png/.jpg/.jpeg/.webp under /public/brands/.
// The artwork was re-exported as PNG/JPG, so the extension is not fixed.
const BRAND_EXTENSIONS = ['.svg', '.png', '.jpg', '.jpeg', '.webp']

function scanBrands () {
  const brands = []
  const brandsPath = path.join(PUBLIC, 'brands')
  if (!fs.existsSync(brandsPath)) return brands
  const bySlug = new Map()
  for (const file of fs.readdirSync(brandsPath)) {
    const name = file.replace(/\..*/, '')
    const ext = path.extname(file).toLowerCase()
    if (!BRAND_EXTENSIONS.includes(ext)) continue
    // One entry per brand: the first extension in BRAND_EXTENSIONS wins.
    const current = bySlug.get(name)
    if (current && BRAND_EXTENSIONS.indexOf(current.ext) <= BRAND_EXTENSIONS.indexOf(ext)) continue
    bySlug.set(name, { ext, entry: { slug: name, imageExists: true, imagePath: '/public/brands/' + file } })
  }
  for (const { entry } of bySlug.values()) brands.push(entry)
  // Also check the known brand slugs that don't have files yet.
  const knownSlugs = ['ezviz', 'hikvision', 'zkteco', 'commax', 'cyber', 'syble', 'datalogic', 'xprinter', 'rongta', 'tp-link']
  for (const slug of knownSlugs) {
    if (!brands.find(b => b.slug === slug)) {
      brands.push({
        slug,
        imageExists: false,
        imagePath: `/public/brands/${slug}.(png|jpg|webp|svg)`,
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