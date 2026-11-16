// C8 verification: the seven home-page sections, in both locales and themes.
//
//   node scripts/c8-home-check.mjs http://localhost:4887
//
// Read-only. Per locale it checks: 200, one h1, the seven sections in order,
// hero slides + autoplay (on, paused by hover / focus / the pause button, off
// under reduced motion), RTL arrow mirroring, the ten category links (all 200),
// tab ARIA + keyboard, the marquee (paused on hover, static under reduced
// motion, no duplicated accessible logos), the About teaser showing no numbers,
// three latest posts, CTA contact links from settings, landmarks + skip link,
// console errors. Writes home-{en,ar}-{light,dark}-{375,768,1280}.png (full page)
// and refreshes assets-source/generated/phase-c-contact-sheet.html. Finally runs
// axe (serious/critical only) on both locales, both themes, 375 and 1280.

import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'

const BASE = (process.argv[2] || 'http://localhost:4887').replace(/\/$/, '')
const GENERATED = path.join(process.cwd(), 'assets-source', 'generated')
const OUT = path.join(GENERATED, 'c8')
const SHEET = path.join(GENERATED, 'phase-c-contact-sheet.html')

const LOCALES = ['en', 'ar']
const THEMES = ['light', 'dark']
const SHOT_WIDTHS = [375, 768, 1280]
const AXE_WIDTHS = [375, 1280]

const messages = {
  en: JSON.parse(fs.readFileSync(path.join(process.cwd(), 'messages', 'en.json'), 'utf8')),
  ar: JSON.parse(fs.readFileSync(path.join(process.cwd(), 'messages', 'ar.json'), 'utf8')),
}

const results = []
const consoleErrors = []
const axeFindings = []
const shots = []
const notes = []
let failed = 0

function check(name, ok, detail = '') {
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failed += 1
}

async function launch() {
  const attempts = [{}, { channel: 'msedge' }, { channel: 'chrome' }]
  let lastError
  for (const options of attempts) {
    try {
      return await chromium.launch(options)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError
}

/**
 * Navigate to the home page and settle. `networkidle` occasionally never fires
 * here (the page keeps a long-lived request open), so this waits for `load`,
 * which still covers images, and retries once.
 */
async function gotoHome(page, locale) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await page.goto(`${BASE}/${locale}`, { waitUntil: 'load', timeout: 45000 })
      await page.waitForTimeout(600)
      return { ok: true, status: response?.status() ?? 0 }
    } catch {
      if (attempt === 1) return { ok: false, status: 0 }
      await page.waitForTimeout(500)
    }
  }
  return { ok: false, status: 0 }
}

const browser = await launch()

async function newContext({ locale, theme, width = 1280, reducedMotion = 'no-preference' }) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion,
    colorScheme: theme,
    locale: locale === 'ar' ? 'ar-EG' : 'en-GB',
  })
  await context.addInitScript((value) => {
    try {
      window.localStorage.setItem('alpha-theme', value)
    } catch {
      /* storage blocked */
    }
  }, theme)
  return context
}

function watch(page, label) {
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`${label}: ${message.text().slice(0, 180)}`)
  })
  page.on('pageerror', (error) => consoleErrors.push(`${label}: pageerror ${error.message.slice(0, 180)}`))
}

/** Heading text of the visible slide, used to detect a slide change. */
async function slideTitle(page) {
  return page.evaluate(() => {
    const region = document.querySelector('[aria-roledescription="carousel"]')
    return region?.querySelector('h1')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
  })
}

/** Accessible names of the page's top-level sections, in document order. */
async function sectionNames(page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('main > section')).map((section) => {
      const labelledBy = section.getAttribute('aria-labelledby')
      const byLabel = labelledBy ? document.getElementById(labelledBy)?.textContent : null
      return (
        section.getAttribute('aria-label') ||
        byLabel ||
        section.querySelector('h1, h2, h3')?.textContent?.replace(/\s+/g, ' ').trim() ||
        ''
      ).trim()
    }),
  )
}

const statusCache = new Map()
async function statusOf(page, href) {
  const url = href.startsWith('http') ? href : `${BASE}${href}`
  if (statusCache.has(url)) return statusCache.get(url)
  const response = await page.request.get(url, { maxRedirects: 0, failOnStatusCode: false })
  const status = response.status()
  statusCache.set(url, status)
  return status
}

// ---------------------------------------------------------------------------
// Per-locale sections
// ---------------------------------------------------------------------------
for (const locale of LOCALES) {
  const m = messages[locale]
  const context = await newContext({ locale, theme: 'light', width: 1280 })
  const page = await context.newPage()
  watch(page, `home-${locale}`)

  try {

  const nav = await gotoHome(page, locale)
  check(`${locale}: home returns 200`, nav.status === 200, `status ${nav.status}`)

  // --- headings and section order -------------------------------------------
  const h1s = await page.locator('main h1').count()
  check(`${locale}: exactly one h1`, h1s === 1, `${h1s} found`)

  const names = await sectionNames(page)
  const expected = [
    m.hero.region,
    m.categories.title,
    m.products.title,
    m.brands.title,
    m.about.title,
    m.blog.latestTitle,
    m.contact.title,
  ]
  const positions = expected.map((label) => names.indexOf(label))
  check(
    `${locale}: seven sections present in order`,
    positions.every((position) => position >= 0) && positions.every((p, i) => i === 0 || p > positions[i - 1]),
    positions.join(','),
  )

  // --- landmarks + skip link ------------------------------------------------
  const landmarks = await page.evaluate(() => ({
    header: !!document.querySelector('header'),
    main: !!document.querySelector('main#main'),
    footer: !!document.querySelector('footer'),
    skip: (() => {
      const first = document.querySelector('a[href="#main"]')
      return !!first && first === document.querySelector('a, button, input, select, textarea')
    })(),
  }))
  check(
    `${locale}: landmarks and skip link`,
    landmarks.header && landmarks.main && landmarks.footer && landmarks.skip,
    JSON.stringify(landmarks),
  )

  // --- hero -----------------------------------------------------------------
  const carousel = page.locator('[aria-roledescription="carousel"]')
  check(`${locale}: hero is a labelled carousel`, (await carousel.count()) === 1 && !!(await carousel.getAttribute('aria-label')))

  const dots = carousel.locator('button[data-slide-dot]')
  check(`${locale}: hero has 3 slides`, (await dots.count()) === 3, `${await dots.count()} dots`)

  const nextButton = carousel.getByRole('button', { name: m.hero.next })
  const prevButton = carousel.getByRole('button', { name: m.hero.previous })
  const first = await slideTitle(page)
  await nextButton.click()
  await page.waitForTimeout(300)
  const afterNext = await slideTitle(page)
  await prevButton.click()
  await page.waitForTimeout(300)
  const afterPrev = await slideTitle(page)
  check(`${locale}: next changes the slide`, afterNext !== first, afterNext.slice(0, 40))
  check(`${locale}: previous returns`, afterPrev === first, afterPrev.slice(0, 40))

  // Autoplay advances on its own (7s interval, allow slack). The pointer is moved
  // away first: resting on the region is itself a pause condition.
  await page.mouse.move(0, 0)
  await page.waitForTimeout(7600)
  const autoplayed = await slideTitle(page)
  check(`${locale}: autoplay advances the slide`, autoplayed !== first, autoplayed.slice(0, 40))

  // Hover pauses it.
  const box = await carousel.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  const hoverStart = await slideTitle(page)
  await page.waitForTimeout(7600)
  const hoverEnd = await slideTitle(page)
  check(`${locale}: hover pauses autoplay`, hoverStart === hoverEnd)
  await page.mouse.move(0, 0)

  // Keyboard focus pauses it.
  await page.getByRole('button', { name: m.hero.pause }).focus()
  const focusStart = await slideTitle(page)
  await page.waitForTimeout(7600)
  const focusEnd = await slideTitle(page)
  check(`${locale}: focus pauses autoplay`, focusStart === focusEnd)

  // The visible pause control stops it for good. Addressed by `aria-pressed`
  // because the button's own label flips as soon as it is pressed.
  const pauseToggle = carousel.locator('button[aria-pressed]')
  await pauseToggle.click()
  const pausedPressed = await pauseToggle.getAttribute('aria-pressed')
  const pausedStart = await slideTitle(page)
  await page.mouse.move(0, 0)
  await page.waitForTimeout(7600)
  const pausedEnd = await slideTitle(page)
  check(`${locale}: pause button stops autoplay`, pausedPressed === 'true' && pausedStart === pausedEnd, `pressed=${pausedPressed}`)
  const toggledLabel = await pauseToggle.getAttribute('aria-label')
  check(`${locale}: pause button turns into play`, toggledLabel === m.hero.play, toggledLabel ?? '')

  // Arrow glyphs are mirrored in Arabic.
  const mirrored = await page.evaluate(() => {
    const svg = document.querySelector('[aria-roledescription="carousel"] svg.lucide-chevron-right')
    if (!svg) return { found: false, scaleX: 0 }
    const style = window.getComputedStyle(svg)
    // `rtl:-scale-x-100` compiles to the standalone `scale` property; older
    // utilities use a transform matrix, so both are read.
    const scaleValue = style.scale
    if (scaleValue && scaleValue !== 'none') return { found: true, scaleX: Number(scaleValue.split(' ')[0]) }
    const match = style.transform.match(/matrix\(([^,]+),/)
    return { found: true, scaleX: match ? Number(match[1]) : 1 }
  })
  check(
    `${locale}: chevrons point the right way`,
    mirrored.found && (locale === 'ar' ? mirrored.scaleX < 0 : mirrored.scaleX > 0),
    `scaleX=${mirrored.scaleX}`,
  )

  // Swipe moves the slide in the reading direction.
  const swipe = await page.evaluate(async () => {
    const region = document.querySelector('[aria-roledescription="carousel"]')
    const before = region.querySelector('h1').textContent
    const touch = (type, clientX) => {
      const target = region
      const event = new Event(type, { bubbles: true })
      const point = { clientX, clientY: 200, identifier: 0, target }
      Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [point] })
      Object.defineProperty(event, 'changedTouches', { value: [point] })
      target.dispatchEvent(event)
    }
    touch('touchstart', 300)
    touch('touchend', 120)
    await new Promise((resolve) => setTimeout(resolve, 350))
    return { before, after: region.querySelector('h1').textContent }
  })
  check(`${locale}: swipe advances the slide`, swipe.before !== swipe.after)

  // --- categories -----------------------------------------------------------
  const categories = await page.evaluate((label) => {
    const section = Array.from(document.querySelectorAll('main > section')).find((element) => {
      const byLabel = element.getAttribute('aria-labelledby')
      const name = element.getAttribute('aria-label') || (byLabel ? document.getElementById(byLabel)?.textContent : '') || element.querySelector('h2')?.textContent
      return name?.trim() === label
    })
    return section ? Array.from(section.querySelectorAll('a[href*="/products?category="]')).map((a) => a.getAttribute('href')) : []
  }, m.categories.title)
  check(`${locale}: category grid has 10 cards`, categories.length === 10, `${categories.length} links`)

  const categoryStatuses = []
  for (const href of categories) categoryStatuses.push(await statusOf(page, href))
  check(
    `${locale}: every category link returns 200`,
    categoryStatuses.length === 10 && categoryStatuses.every((status) => status === 200),
    categoryStatuses.join(','),
  )

  // --- product tabs ---------------------------------------------------------
  const tablist = page.getByRole('tablist')
  const tabs = page.getByRole('tab')
  const panels = page.locator('[role="tabpanel"]')
  check(
    `${locale}: three filter tabs`,
    (await tablist.count()) === 1 && (await tabs.count()) === 3 && (await panels.count()) === 3,
    `${await tabs.count()} tabs / ${await panels.count()} panels`,
  )

  const tabLabels = await tabs.allTextContents()
  check(
    `${locale}: tab labels are All / Featured / New`,
    tabLabels[0] === m.products.allProducts && tabLabels[1] === m.products.tabFeatured && tabLabels[2] === m.products.tabNew,
    tabLabels.join(' | '),
  )

  const initial = await page.evaluate(() => {
    const all = Array.from(document.querySelectorAll('[role="tab"]'))
    const selected = all.findIndex((tab) => tab.getAttribute('aria-selected') === 'true')
    const visiblePanels = Array.from(document.querySelectorAll('[role="tabpanel"]')).filter((panel) => !panel.hasAttribute('hidden'))
    return {
      selected,
      visible: visiblePanels.length,
      controls: all.every((tab) => !!document.getElementById(tab.getAttribute('aria-controls'))),
      labelled: visiblePanels.every((panel) => !!document.getElementById(panel.getAttribute('aria-labelledby'))),
      tabIndexes: all.map((tab) => tab.getAttribute('tabindex')),
    }
  })
  check(
    `${locale}: tab ARIA is wired`,
    initial.selected === 0 &&
      initial.visible === 1 &&
      initial.controls &&
      initial.labelled &&
      initial.tabIndexes[0] === '0' &&
      initial.tabIndexes[1] === '-1',
    JSON.stringify(initial),
  )

  await tabs.nth(0).focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(150)
  const afterArrow = await page.evaluate(() => {
    const all = Array.from(document.querySelectorAll('[role="tab"]'))
    return {
      selected: all.findIndex((tab) => tab.getAttribute('aria-selected') === 'true'),
      focused: all.findIndex((tab) => tab === document.activeElement),
      cards: Array.from(document.querySelectorAll('[role="tabpanel"]')).filter((p) => !p.hasAttribute('hidden'))[0]
        ?.querySelectorAll('article').length,
    }
  })
  const expectedTab = locale === 'ar' ? 2 : 1
  check(
    `${locale}: arrow key moves the selected tab`,
    afterArrow.selected === expectedTab && afterArrow.focused === expectedTab,
    JSON.stringify(afterArrow),
  )
  check(`${locale}: the panel changes with the tab`, (afterArrow.cards ?? 0) > 0, `${afterArrow.cards} cards`)

  await page.keyboard.press('End')
  await page.waitForTimeout(150)
  const afterEnd = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[role="tab"]')).findIndex((tab) => tab.getAttribute('aria-selected') === 'true'),
  )
  await page.keyboard.press('Home')
  await page.waitForTimeout(150)
  const afterHome = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[role="tab"]')).findIndex((tab) => tab.getAttribute('aria-selected') === 'true'),
  )
  check(`${locale}: Home and End jump to the ends`, afterEnd === 2 && afterHome === 0, `${afterEnd}/${afterHome}`)

  // --- brands marquee -------------------------------------------------------
  const marquee = await page.evaluate(() => {
    const track = document.querySelector('.marquee-track')
    if (!track) return null
    const all = Array.from(track.children)
    const clones = track.querySelectorAll('[data-marquee-clone]')
    const readable = all.filter((item) => item.getAttribute('aria-hidden') !== 'true')
    return {
      total: all.length,
      clones: clones.length,
      readable: readable.length,
      namedLinks: readable.filter((item) => !!item.querySelector('a')?.getAttribute('aria-label')).length,
      animationName: window.getComputedStyle(track).animationName,
      heading: document.getElementById('home-brands')?.textContent?.trim() ?? '',
    }
  })
  check(
    `${locale}: marquee shows each logo once to AT`,
    !!marquee && marquee.total === 20 && marquee.clones === 10 && marquee.readable === 10 && marquee.namedLinks === 10,
    JSON.stringify(marquee),
  )
  check(
    `${locale}: marquee heading is neutral`,
    !!marquee && marquee.heading === m.brands.title && !/authori[sz]ed|official/i.test(marquee.heading),
    marquee?.heading ?? '',
  )
  check(`${locale}: marquee animates`, !!marquee && marquee.animationName.includes('marquee'), marquee?.animationName ?? '')

  const brandLink = page.locator('.marquee-track a').first()
  await page.evaluate(() => {
    const html = document.documentElement
    const previous = html.style.scrollBehavior
    html.style.scrollBehavior = 'auto'
    document.querySelector('.marquee-window')?.scrollIntoView({ block: 'center' })
    html.style.scrollBehavior = previous
  })
  await page.waitForTimeout(300)
  const windowBox = await page.locator('.marquee-window').boundingBox()
  await page.mouse.move(windowBox.x + windowBox.width / 2, windowBox.y + windowBox.height / 2)
  await page.waitForTimeout(250)
  const hoverState = await page.evaluate(
    () => window.getComputedStyle(document.querySelector('.marquee-track')).animationPlayState,
  )
  check(`${locale}: marquee pauses on hover`, hoverState === 'paused', hoverState)

  await page.mouse.move(0, 0)
  await brandLink.focus()
  await page.waitForTimeout(250)
  const focusState = await page.evaluate(
    () => window.getComputedStyle(document.querySelector('.marquee-track')).animationPlayState,
  )
  check(`${locale}: marquee pauses on focus`, focusState === 'paused', focusState)
  await page.evaluate(() => document.activeElement?.blur())

  // --- about teaser ---------------------------------------------------------
  const teaser = await page.evaluate((label) => {
    const section = Array.from(document.querySelectorAll('main > section')).find((element) => {
      const heading = element.querySelector('h2')
      return heading?.textContent?.trim() === label
    })
    const text = section?.textContent?.replace(/\s+/g, ' ') ?? ''
    return { text, hasStats: /\d{2,}\s*\+/.test(text) || /stats/i.test(text) }
  }, m.about.title)
  check(`${locale}: About teaser shows no statistics`, !!teaser.text && !teaser.hasStats, `${teaser.text.length} chars`)

  // --- latest posts ---------------------------------------------------------
  const posts = await page.evaluate((label) => {
    const section = Array.from(document.querySelectorAll('main > section')).find(
      (element) => element.querySelector('h2')?.textContent?.trim() === label,
    )
    if (!section) return { found: false, cards: 0, hrefs: [] }
    const cards = Array.from(section.querySelectorAll('article'))
    return { found: true, cards: cards.length, hrefs: cards.map((card) => card.querySelector('a')?.getAttribute('href') ?? '') }
  }, m.blog.latestTitle)
  check(`${locale}: three latest posts`, posts.found && posts.cards === 3, JSON.stringify(posts.cards))
  const postStatuses = []
  for (const href of posts.hrefs) if (href) postStatuses.push(await statusOf(page, href))
  check(
    `${locale}: latest post links return 200`,
    postStatuses.length === 3 && postStatuses.every((status) => status === 200),
    postStatuses.join(','),
  )

  // --- CTA banner -----------------------------------------------------------
  const cta = await page.evaluate((label) => {
    const section = Array.from(document.querySelectorAll('main > section')).find(
      (element) => element.querySelector('h2')?.textContent?.trim() === label,
    )
    if (!section) return { found: false }
    const links = Array.from(section.querySelectorAll('a')).map((a) => a.getAttribute('href') ?? '')
    return { found: true, links }
  }, m.contact.title)
  const waLink = cta.links?.find((href) => href.includes('wa.me'))
  const telLink = cta.links?.find((href) => href.startsWith('tel:'))
  check(
    `${locale}: CTA WhatsApp number comes from settings`,
    !!waLink && waLink.includes('201203361381'),
    waLink ?? 'missing',
  )
  check(
    `${locale}: CTA tel: link is normalised`,
    telLink === 'tel:+201090665078',
    telLink ?? 'missing',
  )

  // --- hero image priority --------------------------------------------------
  const lazyInHero = await page.evaluate(() => {
    const region = document.querySelector('[aria-roledescription="carousel"]')
    if (!region) return { images: 0, lazy: 0, heroFiles: false }
    const images = Array.from(region.querySelectorAll('img'))
    return {
      images: images.length,
      lazy: images.filter((img) => img.getAttribute('loading') === 'lazy').length,
      heroFiles: images.some((img) => img.currentSrc.includes('/hero/')),
    }
  })
  check(`${locale}: hero art is not lazy-loaded`, lazyInHero.lazy === 0, JSON.stringify(lazyInHero))
  if (lazyInHero.heroFiles) notes.push(`${locale}: owner hero artwork in use`)
  else notes.push(`${locale}: no public/hero files, drawn placeholder art in use`)

  // --- tabs/panel count sanity for the empty state --------------------------
  const emptyStates = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[role="tabpanel"]')).filter((panel) => panel.querySelector('article') === null).length,
  )
  notes.push(`${locale}: panels with no cards (empty state) = ${emptyStates}`)

  } catch (error) {
    check(`${locale}: audit crashed`, false, String(error).slice(0, 160))
  } finally {
    await context.close()
  }
}

// ---------------------------------------------------------------------------
// Reduced motion: no autoplay, no marquee animation
// ---------------------------------------------------------------------------
for (const locale of LOCALES) {
  const m = messages[locale]
  const context = await newContext({ locale, theme: 'light', width: 1280, reducedMotion: 'reduce' })
  const page = await context.newPage()
  watch(page, `rm-${locale}`)
  await gotoHome(page, locale)

  const start = await slideTitle(page)
  await page.waitForTimeout(7600)
  const end = await slideTitle(page)
  check(`${locale}: no autoplay under reduced motion`, start === end, end.slice(0, 40))

  const marquee = await page.evaluate(() => {
    const track = document.querySelector('.marquee-track')
    const clones = Array.from(document.querySelectorAll('[data-marquee-clone]'))
    return {
      animation: window.getComputedStyle(track).animationName,
      wrap: window.getComputedStyle(track).flexWrap,
      clonesVisible: clones.filter((clone) => window.getComputedStyle(clone).display !== 'none').length,
      windowOverflow: window.getComputedStyle(document.querySelector('.marquee-window')).overflow,
    }
  })
  check(
    `${locale}: marquee is static and wrapped under reduced motion`,
    marquee.animation === 'none' && marquee.wrap === 'wrap' && marquee.clonesVisible === 0 && marquee.windowOverflow === 'visible',
    JSON.stringify(marquee),
  )
  await context.close()
}

// ---------------------------------------------------------------------------
// Screenshots (full page)
// ---------------------------------------------------------------------------
fs.mkdirSync(OUT, { recursive: true })
for (const locale of LOCALES) {
  for (const theme of THEMES) {
    for (const width of SHOT_WIDTHS) {
      const context = await newContext({ locale, theme, width })
      const page = await context.newPage()
      watch(page, `shot-${locale}-${theme}-${width}`)
      try {
      await gotoHome(page, locale)
      // Scroll through the page once so every `Reveal` animation has run; they
      // are `once: true`, so a full-page capture after this shows real content
      // instead of the pre-reveal opacity: 0 state.
      await page.evaluate(async () => {
        const html = document.documentElement
        const previous = html.style.scrollBehavior
        // `scroll-behavior: smooth` would make each step interrupt the last one.
        html.style.scrollBehavior = 'auto'
        const step = Math.max(300, Math.floor(window.innerHeight * 0.6))
        const height = html.scrollHeight
        for (let y = 0; y <= height; y += step) {
          window.scrollTo(0, y)
          await new Promise((resolve) => setTimeout(resolve, 80))
        }
        window.scrollTo(0, 0)
        html.style.scrollBehavior = previous
      })
      await page.waitForTimeout(700)
      const stillTransparent = await page.evaluate(
        () =>
          Array.from(document.querySelectorAll('main *')).filter((element) => {
            const style = window.getComputedStyle(element)
            return style.opacity === '0' && element.getBoundingClientRect().height > 0
          }).length,
      )
      check(`shot ${locale}-${theme}-${width}: reveals visible`, stillTransparent === 0, `${stillTransparent} transparent`)
      const file = `home-${locale}-${theme}-${width}.png`
      await page.screenshot({ path: path.join(OUT, file), fullPage: true })
      const applied = await page.evaluate(() => ({
        theme: document.documentElement.getAttribute('data-theme'),
        dir: document.documentElement.getAttribute('dir'),
      }))
      check(
        `shot ${file}`,
        applied.theme === theme && applied.dir === (locale === 'ar' ? 'rtl' : 'ltr'),
        `${applied.theme}/${applied.dir}`,
      )
      shots.push({ file, locale, theme, width })
      } catch (error) {
        check(`shot ${locale}-${theme}-${width}-${width}`, false, String(error).slice(0, 140))
      } finally {
        await context.close()
      }
    }
  }
}

// ---------------------------------------------------------------------------
// axe on the home page
// ---------------------------------------------------------------------------
for (const locale of LOCALES) {
  for (const theme of THEMES) {
    for (const width of AXE_WIDTHS) {
      const context = await newContext({ locale, theme, width })
      const page = await context.newPage()
      watch(page, `axe-${locale}-${theme}-${width}`)
      try {
      await gotoHome(page, locale)
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      for (const violation of axe.violations) {
        if (violation.impact !== 'serious' && violation.impact !== 'critical') continue
        axeFindings.push({
          id: violation.id,
          impact: violation.impact,
          help: violation.help,
          where: `${locale}/${theme}/${width}`,
          selectors: violation.nodes.map((node) => node.target.join(' ')).slice(0, 4),
        })
      }
      } catch (error) {
        check(`axe ${locale}/${theme}/${width}`, false, String(error).slice(0, 140))
      } finally {
        await context.close()
      }
    }
  }
}

await browser.close()

// ---------------------------------------------------------------------------
// Contact sheet
// ---------------------------------------------------------------------------
const shotRows = shots
  .map(
    (shot) => `      <figure class="shot">
        <img src="c8/${shot.file}" alt="${shot.file}" loading="lazy" />
        <figcaption>${shot.locale} · ${shot.theme} · ${shot.width}px</figcaption>
      </figure>`,
  )
  .join('\n')

const axeRows = axeFindings.length
  ? axeFindings
      .map(
        (finding) =>
          `<tr><td>${finding.id}</td><td>${finding.impact}</td><td>${finding.where}</td><td><code>${finding.selectors.join('<br>')}</code></td></tr>`,
      )
      .join('')
  : '<tr><td colspan="4">No serious or critical axe violations.</td></tr>'

const failures = results.filter((line) => line.startsWith('FAIL'))

const sheet = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Phase C — home page contact sheet (C8)</title>
    <style>
      :root { color-scheme: light; }
      body { margin: 0; padding: 32px; font: 14px/1.6 system-ui, -apple-system, Segoe UI, sans-serif; background: #f6f6f9; color: #16161d; }
      h1 { font-size: 22px; margin: 0 0 4px; }
      h2 { font-size: 15px; margin: 32px 0 10px; text-transform: uppercase; letter-spacing: .12em; color: #4a4a5a; }
      .meta { color: #55556a; margin: 0 0 8px; }
      .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 18px; }
      .shot { margin: 0; background: #fff; border: 1px solid #e2e2ee; border-radius: 12px; overflow: hidden; }
      .shot img { display: block; width: 100%; height: auto; background: #fff; }
      figcaption { padding: 8px 10px; font-size: 12px; color: #55556a; border-top: 1px solid #eee; }
      table { border-collapse: collapse; width: 100%; background: #fff; border: 1px solid #e2e2ee; }
      th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #eee; vertical-align: top; }
      code { font-size: 12px; color: #33334a; }
      .ok { color: #0b6b4a; font-weight: 600; }
      .bad { color: #a11; font-weight: 600; }
      ul { background: #fff; border: 1px solid #e2e2ee; border-radius: 12px; padding: 12px 12px 12px 30px; margin: 0; }
      li { font-size: 12.5px; }
      li.f { color: #a11; }
    </style>
  </head>
  <body>
    <h1>Phase C — home page contact sheet (C8)</h1>
    <p class="meta">${shots.length} full-page captures · 7 sections × en/ar × light/dark · ${AXE_WIDTHS.join('/')}px axe passes · base: ${BASE}</p>
    <p class="meta">Checks: <span class="${failures.length ? 'bad' : 'ok'}">${results.length - failures.length}/${results.length} passed</span> · axe: <span class="${axeFindings.length ? 'bad' : 'ok'}">${axeFindings.length ? `${axeFindings.length} serious/critical` : 'zero serious or critical'}</span></p>

    <h2>Captures</h2>
    <div class="grid">
${shotRows}
    </div>

    <h2>axe-core (serious / critical)</h2>
    <table>
      <thead><tr><th>Rule</th><th>Impact</th><th>Where</th><th>Targets</th></tr></thead>
      <tbody>${axeRows}</tbody>
    </table>

    <h2>Checks</h2>
    <ul>
${results.map((line) => `      <li class="${line.startsWith('FAIL') ? 'f' : ''}">${line}</li>`).join('\n')}
    </ul>
  </body>
</html>
`

fs.mkdirSync(path.dirname(SHEET), { recursive: true })
fs.writeFileSync(SHEET, sheet)

console.log(results.join('\n'))
for (const note of notes) console.log(`NOTE  ${note}`)
console.log('')
console.log(`${results.length - failed}/${results.length} checks passed`)
console.log(`screenshots: ${shots.length} -> ${OUT}`)
console.log(`contact sheet: ${SHEET}`)
if (consoleErrors.length) {
  console.log(`\nconsole errors (${consoleErrors.length}):`)
  for (const error of consoleErrors) console.log(` - ${error}`)
} else {
  console.log('console: zero errors')
}
if (axeFindings.length) {
  console.log(`\naxe serious/critical: ${axeFindings.length} findings`)
  for (const finding of axeFindings) console.log(` - [${finding.impact}] ${finding.id} on ${finding.where} :: ${finding.selectors.join(' ')}`)
} else {
  console.log('axe: zero serious or critical violations')
}

process.exit(failed || consoleErrors.length || axeFindings.length ? 1 : 0)
