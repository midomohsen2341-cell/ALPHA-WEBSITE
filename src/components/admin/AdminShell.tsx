import { ExternalLink } from 'lucide-react'
import { Logo } from '@/components/brand/Logo'
import { Link } from '@/i18n/navigation'
import { AdminHeaderControls } from './AdminHeaderControls'
import { AdminNav, type AdminNavItem } from './AdminNav'
import { AdminSignOut } from './AdminSignOut'

type Props = {
  locale: string
  roleLabel: string
  email: string | null
  nav: AdminNavItem[]
  labels: { storefront: string; signOut: string; dashboard: string }
  children: React.ReactNode
}

/**
 * Dashboard chrome: a slim top bar plus a sidebar on large screens and a
 * horizontally scrolling nav strip on mobile. The bar carries the language
 * switch and the theme toggle; the sidebar follows the document direction, so
 * it sits on the right in Arabic. Deliberately separate from the storefront
 * header/footer so staff never see cart or wishlist controls here.
 */
export function AdminShell({ locale, roleLabel, email, nav, labels, children }: Props) {
  return (
    <div className="min-h-dvh bg-muted/30">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-2 gap-y-2 px-3 py-2.5 sm:gap-x-3 sm:px-4 sm:py-3">
          <Link href="/admin" className="flex min-w-0 items-center gap-2" aria-label={labels.dashboard}>
            <Logo fit="width" href={null} className="w-[104px] sm:w-[132px]" />
          </Link>
          <span className="hidden rounded-full bg-brand-tint px-2.5 py-1 text-[11px] font-semibold text-brand sm:inline">
            {labels.dashboard}
          </span>
          <span className="hidden rounded-full border border-line px-2.5 py-1 text-[11px] font-medium text-ink-soft md:inline">
            {roleLabel}
          </span>
          <div className="ms-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
            <Link
              href="/"
              className="hidden items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink-soft transition hover:border-brand/30 hover:text-brand xl:inline-flex"
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              {labels.storefront}
            </Link>
            {email ? (
              <span className="hidden max-w-[180px] truncate text-xs text-ink-soft lg:inline" dir="ltr">
                {email}
              </span>
            ) : null}
            <AdminHeaderControls />
            <AdminSignOut locale={locale} label={labels.signOut} />
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1400px] flex-col gap-4 px-3 py-4 sm:px-4 sm:py-5 lg:flex-row lg:gap-6 lg:py-8">
        <aside className="min-w-0 lg:w-56 lg:shrink-0">
          <div className="overflow-hidden rounded-card border border-line bg-surface p-1.5 shadow-card sm:p-2">
            <AdminNav items={nav} locale={locale} />
          </div>
        </aside>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  )
}
