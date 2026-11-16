import { Container } from '@/components/ui/Container'

/**
 * Product page skeleton. Mirrors the real grid (gallery left, purchase block
 * right) so the transition to content does not move anything: same max width,
 * same two columns from `lg`, same aspect ratio for the gallery.
 */
export default function ProductLoading() {
  return (
    <Container className="py-10 sm:py-14">
      <div className="mb-6 h-4 w-64 animate-pulse rounded bg-line/60" />
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <div className="aspect-square w-full animate-pulse rounded-card bg-muted" />
        <div>
          <div className="h-6 w-32 animate-pulse rounded-full bg-line/60" />
          <div className="mt-4 h-8 w-3/4 animate-pulse rounded bg-line/70" />
          <div className="mt-3 h-4 w-full animate-pulse rounded bg-line/40" />
          <div className="mt-2 h-4 w-2/3 animate-pulse rounded bg-line/40" />
          <div className="mt-6 h-20 animate-pulse rounded-card bg-muted/70" />
          <div className="mt-6 h-9 w-40 animate-pulse rounded bg-line/60" />
          <div className="mt-6 h-12 w-full animate-pulse rounded-full bg-brand-tint" />
        </div>
      </div>
      <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-card border border-line bg-surface p-4">
            <div className="aspect-[4/3] animate-pulse rounded-xl bg-muted" />
            <div className="mt-4 h-4 w-3/4 animate-pulse rounded bg-line/60" />
            <div className="mt-2 h-4 w-1/3 animate-pulse rounded bg-line/40" />
          </div>
        ))}
      </div>
    </Container>
  )
}
