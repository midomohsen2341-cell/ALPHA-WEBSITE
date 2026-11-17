import type { Metadata } from 'next'
import Link from 'next/link'
import { siteBaseUrl } from '@/lib/seo'

/**
 * Root fallback for a URL that matches no route at all (for example
 * `/products/unknown` without a locale segment, or a crawler hitting a stale
 * `/old-page`).
 *
 * It exists for two reasons:
 *
 * 1. `metadataBase` — the synthetic 404 document Next generates when no root
 *    layout declares metadata resolved `openGraph.images` against
 *    `http://localhost:0`. Declaring the origin here in the same single helper
 *    the rest of the app uses removes that build warning, and the 404 keeps
 *    absolute URLs like every other document.
 * 2. It is `noindex, follow`: a 404 has no SEO value, but the links it offers
 *    should still be followed.
 *
 * Everything below is inline and self-contained because this tree sits outside
 * `[locale]/layout.tsx`: no intl provider, no Tailwind layer, so the copy is
 * bilingual in one block rather than locale-switched.
 */
export const metadata: Metadata = {
  metadataBase: new URL(siteBaseUrl()),
  title: 'Page not found | Alpha Solutions',
  description: 'The page you are looking for has moved or never existed.',
  robots: { index: false, follow: true },
  openGraph: { images: [{ url: '/opengraph-image.png', width: 1200, height: 630 }] },
  twitter: { card: 'summary_large_image', images: ['/opengraph-image.png'] },
}

export default function RootNotFound() {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        background: '#f7f7fa',
        color: '#0a0a0a',
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        padding: '24px',
      }}
    >
      <div
        style={{
          maxWidth: '520px',
          width: '100%',
          background: '#fff',
          border: '1px solid #e6e4ef',
          borderRadius: '20px',
          padding: '32px',
          textAlign: 'center',
        }}
      >
        <p style={{ margin: 0, fontSize: '12px', letterSpacing: '0.18em', textTransform: 'uppercase', color: '#1a00a8', fontWeight: 600 }}>
          Alpha Solutions
        </p>
        <h1 style={{ margin: '12px 0 0', fontSize: '24px' }}>Page not found</h1>
        <p style={{ margin: '8px 0 0', fontSize: '15px', color: '#4b4b58' }}>
          The page you are looking for has moved, or it never existed.
        </p>
        <p dir="rtl" lang="ar" style={{ margin: '12px 0 0', fontSize: '15px', color: '#4b4b58' }}>
          الصفحة اللي بتدور عليها اتغيّر مكانها أو مش موجودة.
        </p>
        <div style={{ marginTop: '24px', display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'center' }}>
          <Link
            href="/en"
            style={{ borderRadius: '999px', background: '#1a00a8', color: '#fff', padding: '12px 20px', fontSize: '14px', fontWeight: 600, textDecoration: 'none' }}
          >
            Home / الرئيسية
          </Link>
          <Link
            href="/en/products"
            style={{ borderRadius: '999px', border: '1px solid #e6e4ef', color: '#0a0a0a', padding: '12px 20px', fontSize: '14px', fontWeight: 600, textDecoration: 'none' }}
          >
            Products / المنتجات
          </Link>
        </div>
      </div>
    </main>
  )
}
