/**
 * A JSON-LD block. `<` is escaped so page data can never close the script tag
 * early, which was repeated by hand at every call site.
 */
export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  )
}
