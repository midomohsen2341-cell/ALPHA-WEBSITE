import { Container } from '@/components/ui/Container'

export default function ProductsLoading() {
  return (
    <>
      <div className="border-b border-line bg-muted/30">
        <Container className="py-10 sm:py-14">
          <div className="h-4 w-24 animate-pulse rounded bg-line/70" />
          <div className="mt-4 h-8 w-56 animate-pulse rounded bg-line/70" />
          <div className="mt-3 h-4 w-80 max-w-full animate-pulse rounded bg-line/50" />
        </Container>
      </div>
      <Container className="py-10 sm:py-14">
        <div className="mb-6 h-14 animate-pulse rounded-card bg-muted/60" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-card border border-line bg-surface p-4">
              <div className="aspect-[4/3] animate-pulse rounded-xl bg-muted" />
              <div className="mt-4 h-4 w-3/4 animate-pulse rounded bg-line/60" />
              <div className="mt-2 h-4 w-1/2 animate-pulse rounded bg-line/40" />
              <div className="mt-4 h-8 w-24 animate-pulse rounded-full bg-line/50" />
            </div>
          ))}
        </div>
      </Container>
    </>
  )
}
