# UI redesign — brief for the port into this storefront

This is the phased implementation brief. The design is produced outside the repo
(Stitch / v0 / Lovable / Figma Make) using the master prompt in the hand-off
package; this file says how that design lands in `E:\ALPHA WEBSITE` without
breaking logic, data, i18n or tests.

Rules for every phase: **stop at the end of the phase**, report what changed and
what was verified, and wait for approval before starting the next one.

---

## 0. Repo reality check (verified, 16 Nov 2026)

Read this before porting. Several asks in the master prompt cannot be honoured
literally:

| Master prompt says | Reality in this repo |
|---|---|
| Accent **#5D4EDA**, near-black **#0A0A12** | Brand is `#1a00a8` (light) / `#8c7bff` (dark), inverse is `#0a0a0a`. The dark-mode indigo is `#8c7bff` because `#1a00a8` is only 1.50:1 on `#0B0B12`; both values were chosen for AA. Changing the accent is a **palette decision requiring owner approval**, not a styling detail. |
| Radii 12 / 16 / 24 px | Scale is controls 8, tiles/cards 12, panels 20 (`--radius-control/-tile/-card/-panel`). |
| Full-bleed **looping video** hero, plus a video footer | `public/hero/` and `public/categories/` contain only `.gitkeep`. There is no video, no photography and no licensed footage. The hero is `HeroCarousel` (image slides, autoplay with a visible pause control) and falls back to drawn placeholder art when `public/hero/slide-N.jpg` is absent. |
| 10 category tiles **with photos** | Same empty `public/categories/`. Tiles currently render icon + name; photos need real assets from the owner first. |
| Brands marquee, grayscale → colour on hover | The marquee uses logo files under `public/brands/`, and `footer.note` already states that brand marks are placeholders. Do not present them as verified partner logos. |
| 10 homepage sections | Home renders 7: `HeroCarousel`, `CategoryGrid`, `FeaturedProducts`, `BrandMarquee`, `AboutTeaser`, `LatestPosts`, `CtaBanner` (`src/app/[locale]/page.tsx`). New sections (bento "Solutions", "Who is it for", IP vs Analog table, 7-step process, FAQ accordion) are **new scope**: they need new copy in both locales and a data source, and the comparison table needs owner-approved specs. |
| Count-up numbers | Only placeholders, never invented values. `src/lib/copy-guard.ts` blocks claims copy; keep it that way. |

Existing primitives to reuse instead of inventing new ones — `src/components/ui/`:
`Badge`, `Breadcrumb`, `Button`, `Card`, `Container`, `CtaBanner`, `Field`,
`PageHeader`, `PaymentMarks`, `Reveal`, `SectionHeading`, `Skeleton`.
Live token sampler: `/en/_design` and `/ar/_design`.

---

## 1. Non-negotiables (every phase)

- **No raw hex, no ad-hoc px in components.** Map to the semantic tokens in
  `src/app/globals.css`: `--brand`, `--brand-fill`, `--brand-tint`, `--surface`,
  `--surface-2`, `--ink`, `--ink-soft`, `--ink-muted`, `--line`, `--inverse`,
  `--on-inverse*`, `--elevation-*`, `--radius-*`, `--dur-*`, `--ease-out`,
  `--z-*`. If a new value is genuinely needed, add it as a token in both the
  light `:root` and `[data-theme='dark']` blocks and to the `@theme inline`
  mapping, then re-check contrast.
- **Both locales, always.** `messages/en.json` and `messages/ar.json` must keep
  identical key trees (asserted by `src/lib/copy-guard.test.ts`). Arabic is the
  primary language: RTL reading order, `dir`-aware spacing (`ms-`/`me-`,
  `start`/`end`), mirrored chevrons, no hardcoded left/right.
- **Do not invent claims.** No statistics, ratings, reviews, awards, years of
  experience, "authorized/official/certified/partner" wording. Anything unknown
  stays out, or becomes an existing neutral sentence.
- **Do not touch** commerce/app logic, Supabase schema or data, routes, payment
  code, admin screens, `src/lib/data`, or the copy-guard allow-list. A redesign
  changes presentation only.
- **Accessibility floor:** AA contrast, visible focus (existing `:focus-visible`
  ring), controls ≥44 px tall, motion respects `prefers-reduced-motion` (the
  global rule already freezes the marquee; keep new motion inside it).
- **Verification per phase** (all four, from `E:\ALPHA WEBSITE`):
  `npx tsc --noEmit`, `npm run lint`, `npx vitest run`,
  `npx next build --webpack` (background; cold cache ~4–5 min).
  Then `node scripts/ui-audit.mjs --base http://localhost:4887 --out
  assets-source/generated/<phase> --label <phase> --pages "home,about"`. Expect
  the known header tap-target failures until Phase 6; everything else must be zero.

---

## 2. Token mapping (design → code)

| Design intent | Use |
|---|---|
| Accent indigo | `--brand` for text/icons, `--brand-fill` for filled buttons carrying white text |
| Tinted accent surface | `--brand-tint` |
| Off-white page | `--surface` (`#ffffff` in light) |
| Near-black section | `--inverse` + `--on-inverse`, `--on-inverse-soft`, `--on-inverse-muted` (never white at reduced opacity — it failed axe before) |
| Hairline border | `--line` (dark: `--line-strong`) |
| Card radius | `--radius-card` (12 px) — not 16 |
| Pill button | `--radius-control` or `rounded-full`, height ≥44 px |
| Hover lift | `--elevation-md` on hover only, `--dur-base` + `--ease-out` |
| Stagger fade-up | `Reveal` component |
| WhatsApp CTA | `--whatsapp` fill (the AA-safe green), never `#25D366` |

If the owner approves the `#5D4EDA` / `#0A0A12` palette, that is **Phase 0**: change
`--brand`, `--brand-fill`, `--brand-dark`, `--grid-rgb`, `--focus-ring` in `:root`
and the dark equivalents, re-run the contrast comments in `globals.css`,
`scripts/build-logo-assets.mjs`, and re-audit before any layout work.

---

## 3. Phases

### Phase 1 — Hero and header
Scope: `src/components/home/HeroCarousel.tsx`, `src/components/layout/*`
(header/footer chrome), `messages/{en,ar}.json` → `hero`, `header`.
- Cinematic full-height hero using the existing slide model and image-slot rules
  (`public/hero/slide-N.jpg`); keep the pause control, keyboard handling, swipe,
  and the reduced-motion path.
- Header: transparent over hero → solid + blur on scroll; mega-menu keeps its
  existing 10 categories and search items; language switch, wishlist, cart count
  unchanged functionally.
- Stop: report hero at 1440 and 390, RTL check on `/ar`.

### Phase 2 — Home composition
Scope: `src/app/[locale]/page.tsx` order, `src/components/home/*`.
Bento "Solutions" grid and "Who is it for" replaced/added only if copy exists in
both locales; otherwise restyle the existing 7 blocks first.
Stop: report section rhythm, dark/light alternation, empty-state behaviour.

### Phase 3 — Catalogue listing
Scope: `src/app/[locale]/(site)/products/*`, filter/sort UI.
Sticky filter sidebar (drawer under `md`), product grid, sort, pagination —
keeping `src/lib/product-order.ts` and the draft/photo visibility rules in
`src/lib/data/catalog.ts` untouched.
Stop: report filters, empty results, 375 px drawer.

### Phase 4 — Product page
Scope: `src/app/[locale]/(site)/products/[slug]/*`.
Gallery with zoom (inside `--z-lightbox`), price/stock block, quantity, add to
cart + buy now, sticky mobile add-to-cart bar above `--z-fab` accounting,
specs table, related products. No change to cart/checkout actions.
Stop: report gallery, sticky bar, RTL mirroring.

### Phase 5 — Cart and checkout
Scope: `src/app/[locale]/(site)/cart`, `/checkout`, `checkout/*` components.
Single-column layout, COD + card blocks, order summary. Presentation only:
validation, coupon logic, shipping rates and Paymob flow stay as they are.
Stop: report both payment paths and the summary, mobile and desktop.

### Phase 6 — Polish and the tap-target backlog
- Fix the header chrome controls that the audit reports under 44 px (currently
  36×36 and 38×34 buttons, 16 per `about` page at 375 px).
- Sweep every page with `scripts/ui-audit.mjs --pages "home,products,about,_design"`,
  axe serious/critical = 0, zero console errors, zero hydration warnings, no
  horizontal overflow at 375.
Stop: final report with the audit numbers.

---

## 4. Copy that must not drift

- Partnership/authorization wording is deliberately neutral ("installer we
  arrange", "courier companies"). `src/lib/copy-guard.ts` enforces it; a
  redesign must not reintroduce "partner/authorized" phrasing.
- The legal "unauthorised repair" exclusion and payment-status "Authorized"
  label are allow-listed; leave them.
- The `pages` table still has a stale "courier partners" sentence on the
  `shipping` page (DB content, edited in admin, not in code).
