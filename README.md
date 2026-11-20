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

## Shopping flow (current)

- Cart: client-side store (`src/components/cart/`), drawer with free-shipping
  progress and stock clamping.
- Checkout: `/checkout` posts to `placeOrder` in `src/lib/commerce/actions.ts`.
  Prices, shipping, discounts and stock are recomputed on the server from the
  database; the browser never sets the total.
- Orders: COD commits stock through the `commit_order_stock` RPC (idempotent via
  `stock_committed`). Paymob runs the same flow and commits stock only from the
  signed webhook (`src/app/api/payments/paymob/webhook/route.ts`).
- Invoices: `/invoice/[id]` with an HMAC order token (`ORDER_TOKEN_SECRET`) or the
  owning account. Order status and payment status are separate fields, and the
  payment method is printed by name ("Cash on delivery"), not as the raw code.

## Deliberate placeholders

- Brand names and payment marks are neutral placeholders.
- Statistics on `/about` are sample figures with a visible note.
- `/policies/*` is draft text pending legal review; the page says so.
- `/downloads` has no PDFs; requests go to WhatsApp.
- Wishlist, ratings and reviews are not implemented; their pages show a clear,
  translated empty state instead of invented products or reviews.
- Brand artwork is real: `npm run logo:build` derives every logo file from
  `assets-source/alpha-logo-original.png.jpeg` (see `public/README-images.md`).
- Product artwork falls back to a neutral placeholder (`ProductMedia` /
  `placeholder.svg`), never a misleading photo. Stored image paths may be written
  as `/public/...`; `src/lib/images.ts` normalizes them to the served URL.

## Images

```bash
npm run images:scan     # writes src/data/image-manifest.json
npm run images:report   # prints what is missing, grouped by folder
```

Drop files in `public/products/<slug>/1.jpg`, `public/brands/<slug>.svg`,
`public/categories/<slug>.jpg` and `public/hero/slide-1.jpg`. A missing file is
reported by the scan and rendered as the neutral fallback — the layout does not
shift, because every image has explicit dimensions.

## Demo data

The four placeholder "(Sample)" rows are published in Supabase but withheld from
every storefront surface by `heldBackProductSlugs` (`src/data/products.ts`):
listings, featured rows, counts, related products, search, wishlist, sitemap and
the product pages, which answer 404. Nothing is deleted or unpublished.

`SHOW_SAMPLE_PRODUCTS=1` brings them back on a development or staging machine
only; production ignores the flag and always hides them.

## Admin dashboard

`/{locale}/admin` (e.g. `/en/admin`) is a staff-only area with its own chrome.
Role comes from `public.profiles.role` (`admin`, `editor`, `support`, `customer`)
and is read with the user's own session; every page and every server action
re-checks it. Customers get an access-denied screen, anonymous visitors are sent
to `/login`.

- **admin** — everything: catalogue, inventory, coupons, shipping, messages,
  FAQs, company/invoice settings, staff roles, audit log.
- **editor** — catalogue, inventory, coupons, shipping, FAQs, messages, orders.
- **support** — orders (status updates) and contact messages.

Order totals, payment status/method and `stock_committed` are never editable in
the dashboard; the payment webhook owns them and the migration adds a trigger
that rejects staff edits to those columns.

Apply the dashboard migration before relying on the audit trail:

```bash
supabase db push   # or run supabase/migrations/20260501000006_admin_dashboard.sql
```

Until then the audit page shows a notice and staff operations keep working; the
missing-table insert is logged server-side instead of failing the request.
Staff accounts are provisioned by signing up on the storefront and then letting
an admin assign the role on `/admin/staff` — the dashboard cannot create users.

### CSV export and import

Exports are staff-only downloads that respect the current filters and the same
RLS policy as the dashboard (anonymous requests get `401`):

- `GET /api/admin/export/orders?status=&payment=&q=`
- `GET /api/admin/export/products?status=&category=&q=`

Files are UTF-8 with a BOM and CRLF so Excel opens the Arabic columns correctly,
and cells starting with `=`, `+`, `-` or `@` are prefixed with `'` to prevent
formula injection.

`/admin/products` → *Import stock and prices* accepts a CSV and updates existing
products only (never creates, never deletes). Recognised headers: `sku` or
`slug`, plus `price` and/or `stock`.

```csv
sku,price,stock
ALPHA-0001,1999.5,12
```

Preview validates the file and reports each rejected line; **Apply changes**
repeats the same validation and writes it (max 500 updated rows, 1 MB file).
Stock/price updates go through the user session, so a `support` account is
refused by both the action and the database policy, and one audit entry records
the run.

## Not built yet

Wishlist/review persistence, Paymob and Resend credentials,
final product photography, approved company details and legally reviewed
policies. `/sitemap.xml` and `/robots.txt` are generated from the shipped
catalogue in both locales.
