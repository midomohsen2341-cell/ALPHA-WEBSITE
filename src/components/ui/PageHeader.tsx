import { Breadcrumb, type Crumb } from '@/components/ui/Breadcrumb'
import { Container } from '@/components/ui/Container'

type Props = {
  eyebrow?: string
  title: string
  description?: string
  breadcrumb?: Crumb[]
}

/** Indigo page header reused by the inner pages. */
export function PageHeader({ eyebrow, title, description, breadcrumb }: Props) {
  return (
    <section className="relative overflow-hidden border-b border-line bg-brand-tint/60">
      <div aria-hidden="true" className="brand-grid absolute inset-0" />
      <Container className="relative py-12 sm:py-16">
        {breadcrumb ? <Breadcrumb items={breadcrumb} className="mb-6" /> : null}
        {eyebrow ? (
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">{eyebrow}</p>
        ) : null}
        <h1 className="mt-3 max-w-3xl text-3xl font-bold tracking-tight text-ink sm:text-4xl">{title}</h1>
        {description ? (
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-soft sm:text-base">{description}</p>
        ) : null}
      </Container>
    </section>
  )
}
