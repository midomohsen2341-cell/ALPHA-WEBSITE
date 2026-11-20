import Link from 'next/link'

/**
 * Root fallback for a URL that matches no route at all.
 *
 * `src/proxy.ts` prefixes locale-less paths with `/en`, so the URLs that land
 * here are the ones it deliberately skips: anything containing a dot (a stale
 * `/old-page.html`, a crawler probing `/sitemap.xml.bak`), `/api/*` and
 * `/auth/*`. Those get this bilingual 404 instead of Next's bare default.
 *
 * No `metadata` export on purpose. Next ignores `not-found` metadata for
 * request-time 404s — measured: `/api/nope` and `/old-page.html` serve the
 * site-wide title, description and card from `[locale]/layout.tsx`, not
 * anything declared here — so a block of `metadataBase`/Open Graph/Twitter in
 * this file would be dead code that only looks like it works.
 *
 * Everything below is inline and self-contained because this tree sits outside
 * `[locale]/layout.tsx`: no intl provider, no Tailwind layer, so the copy is
 * bilingual in one block rather than locale-switched.
 */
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
