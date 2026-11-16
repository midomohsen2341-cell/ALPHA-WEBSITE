type Values = {
  id?: string
  questionEn?: string
  questionAr?: string
  answerEn?: string
  answerAr?: string
  category?: string | null
  sort?: number
  active?: boolean
}

type Labels = {
  question: string
  answer: string
  category: string
  order: string
  active: string
}

const input = 'rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand/40'
const label = 'flex flex-col gap-1 text-xs font-medium text-ink-soft'

/**
 * Shared fields for the FAQ create and edit forms. A plain render helper rather
 * than a nested component, so the server page can call it twice without
 * defining a component inside render.
 */
export function faqFields(locale: string, labels: Labels, values?: Values) {
  return (
    <>
      {values?.id ? <input type="hidden" name="id" value={values.id} /> : null}
      <input type="hidden" name="locale" value={locale} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          {labels.question} (EN)
          <input name="questionEn" required defaultValue={values?.questionEn ?? ''} className={input} dir="ltr" maxLength={300} />
        </label>
        <label className={label}>
          {labels.question} (AR)
          <input name="questionAr" required defaultValue={values?.questionAr ?? ''} className={input} dir="rtl" maxLength={300} />
        </label>
        <label className={label}>
          {labels.answer} (EN)
          <textarea name="answerEn" required defaultValue={values?.answerEn ?? ''} className={`${input} min-h-20`} dir="ltr" maxLength={2000} />
        </label>
        <label className={label}>
          {labels.answer} (AR)
          <textarea name="answerAr" required defaultValue={values?.answerAr ?? ''} className={`${input} min-h-20`} dir="rtl" maxLength={2000} />
        </label>
        <label className={label}>
          {labels.category}
          <input name="category" defaultValue={values?.category ?? ''} className={input} maxLength={60} />
        </label>
        <label className={label}>
          {labels.order}
          <input name="sortOrder" type="number" min={0} max={999} defaultValue={values?.sort ?? 0} className={input} dir="ltr" />
        </label>
      </div>
      <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-soft">
        <input type="checkbox" name="isActive" defaultChecked={values?.active ?? true} className="size-4" />
        {labels.active}
      </label>
    </>
  )
}
