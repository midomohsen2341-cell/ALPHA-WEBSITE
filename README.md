# Alpha Solutions — bilingual storefront

Next.js (App Router) + TypeScript + Tailwind CSS + next-intl storefront for
Alpha Solutions, a security and technology equipment supplier in Egypt.

## Run it

```sh
npm install
npm run dev        # http://localhost:3000 → redirects to /en or /ar
npm run lint
npm run typecheck
npm run build
```

## Routes (Phase 1)

| Route | Content |
| --- | --- |
| `/` | Hero carousel, category showcase, featured products, brands marquee, About teaser, latest articles, CTA |
| `/categories`, `/categories/[slug]` | All categories and the products inside each |
| `/offers` | Quote-based bundles (no invented discounts) |
| `/blog`, `/blog/[slug]` | Articles from the mock content source |
| `/downloads` | Catalogue / datasheet / guide requests over WhatsApp |
| `/about` | Story, mission and vision, six values, counters, brands |
| `/support` | Support form UI + FAQ accordion |
| `/contact` | Direct channels and how an order works |
| `/policies/[slug]` | Privacy, terms, shipping, returns, warranty (placeholder copy) |

Every route exists once per locale (`/en/...`, `/ar/...`).

## Structure

- `src/app/[locale]/` — pages. `layout.tsx` sets `<html lang dir>`, loads Inter +
  Cairo, and renders the header, footer and WhatsApp button.
- `src/i18n/` — next-intl routing, request config and locale-aware navigation.
  `src/proxy.ts` prefixes every URL with its locale.
- `src/lib/data/` — **the only way components read content**. Async getters for
  categories, products, slides, brands, posts, stats, FAQs and policies. Phase 2
  swaps these bodies for Supabase queries; the UI does not change.
- `src/data/` — mock dataset: `categories.ts`, `products.ts`, and JSON files for
  editorial content (`slides`, `brands`, `posts`, `stats`, `faqs`, `policies`).
- `messages/en.json`, `messages/ar.json` — UI copy. Add a key to both files;
  next-intl throws on a missing message.
- `src/lib/site.ts` — phone, WhatsApp, email and the social list (empty until
  settings exist, which hides the row).
- `src/components/` — `layout/` chrome, `home/` sections, `catalog/` cards,
  `about/` counters, `blog/` cards, `ui/` primitives, `brand/` logo + icons.

## Design system

Defined in `src/app/globals.css` via Tailwind v4 `@theme`:

| Token | Value |
| --- | --- |
| `brand` | `#1A00A8` |
| `brand-dark` | `#12007A` |
| `brand-tint` | `#EEEAFF` |
| `ink` | `#0A0A0A` |
| `muted` | `#F5F5F7` |

Use logical utilities (`ms-`, `me-`, `start-`, `end-`, `text-start`) so the
layout mirrors correctly in Arabic. The brands marquee and carousel pause or
freeze under `prefers-reduced-motion`.

## Deliberate placeholders

- Brand names and payment marks are neutral placeholders.
- Statistics on `/about` are sample figures with a visible note.
- `/policies/*` is marked draft text pending legal review.
- `/downloads` has no PDFs; requests go to WhatsApp.
- Header search, wishlist, cart and account are UI-only; the cart/wishlist
  panels say so. No checkout, accounts or orders exist yet.
- `public/logo.svg` is an original stand-in; drop `/public/logo.png` in and swap
  it into `src/components/brand/Logo.tsx`.
- Product artwork is drawn from the category icon, not photography.

## Not built yet

Supabase (database, auth, storage), the admin dashboard, cart, checkout and
real form/newsletter delivery.
