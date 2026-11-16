import { Container } from '@/components/ui/Container'

/** Offers skeleton: note strip, marked-down grid, coupon cards. */
export default function OffersLoading() {
  return (
    <>
      <div className="border-b border-line bg-muted/30">
        <Container className="py-10 sm:py-14">
          <div className="h-4 w-20 animate-pulse rounded bg-line/70" />
          <div className="mt-4 h-8 w-72 animate-pulse rounded bg-line/70" />
          <div className="mt-3 h-4 w-96 max-w-full animate-pulse rounded bg-line/50" />
        </Container>
      </div>
      <Container className="py-12 sm:py-16">
        <div className="h-16 animate-pulse rounded-card bg-brand-tint/50" />
        <div className="mt-12 h-6 w-52 animate-pulse rounded bg-line/70" />
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-card border border-line bg-surface p-4">
              <div className="aspect-[4/3] animate-pulse rounded-xl bg-muted" />
              <div className="mt-4 h-4 w-3/4 animate-pulse rounded bg-line/60" />
              <div className="mt-2 h-4 w-1/3 animate-pulse rounded bg-line/40" />
            </div>
          ))}
        </div>
        <div className="mt-14 h-6 w-40 animate-pulse rounded bg-line/70" />
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-36 animate-pulse rounded-card border border-line bg-muted/60" />
          ))}
        </div>
      </Container>
    </>
  )
}
