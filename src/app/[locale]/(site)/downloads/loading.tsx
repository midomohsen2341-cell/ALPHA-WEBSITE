import { Container } from '@/components/ui/Container'

/** Downloads skeleton: header, document rows, request panel. */
export default function DownloadsLoading() {
  return (
    <>
      <div className="border-b border-line bg-muted/30">
        <Container className="py-10 sm:py-14">
          <div className="h-4 w-24 animate-pulse rounded bg-line/70" />
          <div className="mt-4 h-8 w-80 animate-pulse rounded bg-line/70" />
          <div className="mt-3 h-4 w-96 max-w-full animate-pulse rounded bg-line/50" />
        </Container>
      </div>
      <Container className="py-12 sm:py-16">
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 rounded-card border border-line bg-surface p-4">
              <div className="size-10 animate-pulse rounded-xl bg-muted" />
              <div className="flex-1">
                <div className="h-4 w-1/3 animate-pulse rounded bg-line/70" />
                <div className="mt-2 h-3 w-2/3 animate-pulse rounded bg-line/40" />
              </div>
              <div className="h-9 w-28 animate-pulse rounded-full bg-brand-tint" />
            </div>
          ))}
        </div>
      </Container>
    </>
  )
}
