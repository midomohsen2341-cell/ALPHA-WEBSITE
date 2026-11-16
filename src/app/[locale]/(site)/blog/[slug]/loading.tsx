import { Container } from '@/components/ui/Container'

/** Article skeleton: centred reading column, cover block, then paragraphs. */
export default function PostLoading() {
  return (
    <Container className="py-10 sm:py-14">
      <div className="mx-auto max-w-3xl">
        <div className="h-3 w-24 animate-pulse rounded bg-line/60" />
        <div className="mt-4 h-9 w-full animate-pulse rounded bg-line/70" />
        <div className="mt-3 h-9 w-2/3 animate-pulse rounded bg-line/60" />
        <div className="mt-4 h-4 w-40 animate-pulse rounded bg-line/50" />
        <div className="mt-8 aspect-[16/9] animate-pulse rounded-card bg-muted" />
        <div className="mt-8 space-y-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className={`h-4 animate-pulse rounded bg-line/40 ${i % 3 === 2 ? 'w-2/3' : 'w-full'}`} />
          ))}
        </div>
      </div>
    </Container>
  )
}
