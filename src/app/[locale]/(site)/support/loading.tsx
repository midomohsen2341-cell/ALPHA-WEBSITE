import { Container } from '@/components/ui/Container'

/** Support skeleton: header, form column, FAQ column. */
export default function SupportLoading() {
  return (
    <>
      <div className="border-b border-line bg-muted/30">
        <Container className="py-10 sm:py-14">
          <div className="h-4 w-24 animate-pulse rounded bg-line/70" />
          <div className="mt-4 h-8 w-96 max-w-full animate-pulse rounded bg-line/70" />
          <div className="mt-3 h-4 w-full max-w-xl animate-pulse rounded bg-line/50" />
        </Container>
      </div>
      <Container className="py-12 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-card border border-line bg-surface p-6">
            <div className="h-5 w-48 animate-pulse rounded bg-line/70" />
            <div className="mt-6 space-y-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-11 animate-pulse rounded-lg bg-muted" />
              ))}
              <div className="h-28 animate-pulse rounded-lg bg-muted" />
              <div className="h-11 w-40 animate-pulse rounded-full bg-brand-tint" />
            </div>
          </div>
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-card border border-line bg-muted/50" />
            ))}
          </div>
        </div>
      </Container>
    </>
  )
}
