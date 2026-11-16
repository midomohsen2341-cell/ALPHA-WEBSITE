import { Container } from '@/components/ui/Container'

/** Blog index skeleton: page header block + the same 3-column card grid. */
export default function BlogLoading() {
  return (
    <>
      <div className="border-b border-line bg-muted/30">
        <Container className="py-10 sm:py-14">
          <div className="h-4 w-24 animate-pulse rounded bg-line/70" />
          <div className="mt-4 h-8 w-64 animate-pulse rounded bg-line/70" />
          <div className="mt-3 h-4 w-96 max-w-full animate-pulse rounded bg-line/50" />
        </Container>
      </div>
      <Container className="py-10 sm:py-14">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="overflow-hidden rounded-card border border-line bg-surface">
              <div className="aspect-[16/10] animate-pulse bg-muted" />
              <div className="p-5">
                <div className="h-3 w-24 animate-pulse rounded bg-line/60" />
                <div className="mt-3 h-5 w-4/5 animate-pulse rounded bg-line/70" />
                <div className="mt-2 h-4 w-full animate-pulse rounded bg-line/40" />
                <div className="mt-4 h-3 w-20 animate-pulse rounded bg-line/50" />
              </div>
            </div>
          ))}
        </div>
      </Container>
    </>
  )
}
