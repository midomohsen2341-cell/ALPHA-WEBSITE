import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

/**
 * The five policies used to live at `/policies/<short-slug>`. C6 publishes them
 * at their full slugs, so the old URLs 301 to the new ones in both locales
 * instead of serving duplicate content.
 */
const LEGACY_POLICIES: Record<string, string> = {
  privacy: 'privacy-policy',
  terms: 'terms-of-service',
  shipping: 'shipping-policy',
  returns: 'refund-policy',
  warranty: 'warranty-terms',
}

const policyRedirects = ['en', 'ar'].flatMap((locale) =>
  Object.entries(LEGACY_POLICIES).map(([from, to]) => ({
    source: `/${locale}/policies/${from}`,
    destination: `/${locale}/${to}`,
    permanent: true,
  })),
)

/**
 * Security headers.
 *
 * The CSP ships as Content-Security-Policy-Report-Only on purpose: it is
 * enforced only after the owner has looked at a deploy with the console open.
 * It already allows everything the storefront actually uses — Paymob's hosted
 * acceptance page (redirect, so no frame needed), Supabase REST/storage and
 * realtime (https + wss), Google Fonts stylesheets, and Next's inline bootstrap
 * script (which needs 'unsafe-inline' until a nonce pipeline exists).
 *
 * `frame-ancestors 'none'` plus X-Frame-Options DENY: the site is never framed.
 */
const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://accept.paymob.com https://js.paymob.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://*.supabase.co https://accept.paymob.com",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://accept.paymob.com https://*.paymob.com",
  "frame-src https://accept.paymob.com https://*.paymob.com",
  "form-action 'self' https://accept.paymob.com https://*.paymob.com",
  "base-uri 'self'",
  "object-src 'none'",
  // No `upgrade-insecure-requests` here: browsers ignore (and log) that
  // directive when the policy is report-only, which filled the console on every
  // page. It belongs in the enforced policy, added at the same time as the rest.
  "frame-ancestors 'none'",
].join('; ')

const securityHeaders = [
  { key: 'Content-Security-Policy-Report-Only', value: CSP_REPORT_ONLY },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(self), usb=(), interest-cohort=()',
  },
]

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
  images: {
    // Blog covers may be stored in Supabase Storage; local covers stay unoptimized-proof.
    remotePatterns: [{ protocol: 'https', hostname: '**.supabase.co' }],
    // AVIF first: same visual quality at roughly half the bytes of JPEG, with
    // WebP as the fallback for older Safari. Hero artwork is the LCP element.
    formats: ['image/avif', 'image/webp'],
  },
  async redirects() {
    return policyRedirects
  },
}

export default withNextIntl(nextConfig)
