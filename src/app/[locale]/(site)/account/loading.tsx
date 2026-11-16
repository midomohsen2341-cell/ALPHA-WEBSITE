import { Container } from '@/components/ui/Container'

/** Account skeleton: profile card plus the account navigation tiles. */
export default function AccountLoading() {
  return (
    <Container className="py-12 sm:py-16">
      <div className="h-8 w-48 animate-pulse rounded bg-line/70" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-card border border-line bg-surface p-6">
            <div className="size-10 animate-pulse rounded-xl bg-muted" />
            <div className="mt-4 h-4 w-2/3 animate-pulse rounded bg-line/70" />
            <div className="mt-2 h-3 w-full animate-pulse rounded bg-line/40" />
          </div>
        ))}
      </div>
    </Container>
  )
}
