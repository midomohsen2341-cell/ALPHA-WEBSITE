'use client'

import Link from 'next/link'
import { useEffect } from 'react'

/**
 * Last-resort boundary: renders when the root layout itself throws, so it must
 * supply its own <html>/<body> and cannot use the intl provider or the design
 * tokens' font variables. Copy is bilingual and inline, styled with the same
 * colours via CSS variables that live on :root, so it still looks like the site.
 *
 * Nothing about the error is rendered: the digest is logged for the server, not
 * shown. No stack traces, no environment values.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[global-error]', error.digest ?? error.message)
  }, [error])

  return (
    <html lang="en" dir="ltr">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: '#f7f7fa',
          color: '#0a0a0a',
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          padding: '24px',
        }}
      >
        <main style={{ maxWidth: '520px', width: '100%', background: '#fff', border: '1px solid #e6e4ef', borderRadius: '20px', padding: '32px', textAlign: 'center' }}>
          <p style={{ margin: 0, fontSize: '12px', letterSpacing: '0.18em', textTransform: 'uppercase', color: '#1a00a8', fontWeight: 600 }}>
            Alpha Solutions
          </p>
          <h1 style={{ margin: '12px 0 0', fontSize: '24px' }}>Something went wrong</h1>
          <p style={{ margin: '8px 0 0', fontSize: '15px', color: '#4b4b58' }}>
            The page could not be loaded. Try again, or go back to the storefront.
          </p>
          <p dir="rtl" lang="ar" style={{ margin: '12px 0 0', fontSize: '15px', color: '#4b4b58' }}>
            تعذّر تحميل الصفحة. جرّب تاني أو ارجع للمتجر.
          </p>
          <div style={{ marginTop: '24px', display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={reset}
              style={{ border: 0, borderRadius: '999px', background: '#1a00a8', color: '#fff', padding: '12px 20px', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}
            >
              Try again / حاول تاني
            </button>
            <Link
              href="/en"
              style={{ borderRadius: '999px', border: '1px solid #e6e4ef', color: '#0a0a0a', padding: '12px 20px', fontSize: '14px', fontWeight: 600, textDecoration: 'none' }}
            >
              Home / الرئيسية
            </Link>
            <Link
              href="/en/products"
              style={{ borderRadius: '999px', border: '1px solid #e6e4ef', color: '#0a0a0a', padding: '12px 20px', fontSize: '14px', fontWeight: 600, textDecoration: 'none' }}
            >
              Products / المنتجات
            </Link>
            <a
              href="https://wa.me/201203361381"
              rel="noopener noreferrer"
              style={{ borderRadius: '999px', border: '1px solid #0b6b4a', color: '#0b6b4a', padding: '12px 20px', fontSize: '14px', fontWeight: 600, textDecoration: 'none' }}
            >
              WhatsApp
            </a>
          </div>
        </main>
      </body>
    </html>
  )
}
