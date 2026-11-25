'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { cx } from '@/lib/cx'
import { saveProductAction, type ActionResult } from '@/lib/admin/actions'
import { PRODUCT_STATUSES_CLIENT } from '@/lib/admin/product-form'

type Option = { id: string; slug: string; name: { en: string; ar: string }; parent_id?: string | null }

type Values = {
  id?: string
  slug?: string
  sku?: string | null
  name?: { en: string; ar: string }
  summary?: { en: string; ar: string } | null
  description?: { en: string; ar: string } | null
  price?: number
  discount_percent?: number
  stock?: number
  status?: string
  category_id?: string | null
  subcategory_id?: string | null
  brand_id?: string | null
  images?: string[]
  is_featured?: boolean
  is_new?: boolean
}

const inputClass = 'rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand/40'
const labelClass = 'flex flex-col gap-1 text-xs font-medium text-ink-soft'

/** Red asterisk that marks a required input (the `required` attribute stays). */
function Required() {
  return (
    <span className="text-red-600" aria-hidden="true">
      {' '}
      *
    </span>
  )
}

function Field({
  label,
  field,
  errors,
  required,
  hint,
  children,
}: {
  label: string
  field: string
  errors?: Record<string, string>
  required?: boolean
  hint?: string
  children: React.ReactNode
}) {
  const code = errors?.[field]
  return (
    <label className={labelClass}>
      <span className={cx(code && 'text-red-700 dark:text-red-400')}>
        {label}
        {required ? <Required /> : null}
      </span>
      {children}
      {code ? <FieldError code={code} /> : null}
      {hint ? <span className="text-[10px] font-normal text-ink-soft/70">{hint}</span> : null}
    </label>
  )
}

function FieldError({ code }: { code: string }) {
  const t = useTranslations('admin')
  const key = `products.fieldErrors.${code}`
  return (
    <span role="alert" className="text-[10px] font-medium text-red-600">
      {t.has(key) ? t(key) : t('products.fieldErrors.invalid')}
    </span>
  )
}

/** One collapsible group. `open` is only set when the group holds an error. */
function Section({
  title,
  open,
  hasError,
  children,
}: {
  title: string
  open?: boolean
  hasError?: boolean
  children: React.ReactNode
}) {
  return (
    <details
      open={open || undefined}
      className="rounded-xl border border-line bg-surface/60 shadow-card"
    >
      <summary className="flex cursor-pointer select-none items-center gap-2 px-3 py-2 text-sm font-semibold text-ink">
        {title}
        {hasError ? (
          <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[10px] font-semibold text-red-600">
            !
          </span>
        ) : null}
      </summary>
      <div className="grid gap-3 px-3 pb-4 sm:grid-cols-2">{children}</div>
    </details>
  )
}

/**
 * Create/edit form for a catalogue entry.
 *
 * Validation happens in the server action. Failures come back as per-field
 * message codes and are shown inline, in the current locale, with the section
 * that holds them open. The two submit buttons set the stored status via
 * `intent`, so a new product can be parked as a draft in one click.
 */
export function ProductForm({
  locale,
  categories,
  brands,
  values,
}: {
  locale: string
  categories: Option[]
  brands: Option[]
  values?: Values
}) {
  const t = useTranslations('admin')
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(saveProductAction, null)
  const errors = state && !state.ok ? state.fields : undefined
  const name = (option: Option) => option.name[locale === 'ar' ? 'ar' : 'en']
  const has = (...fields: string[]) => Boolean(fields.some((field) => errors?.[field]))

  return (
    <form
      action={formAction}
      className="space-y-3 rounded-card border border-line bg-surface p-4 shadow-card sm:p-5"
    >
      <input type="hidden" name="locale" value={locale} />
      {values?.id ? <input type="hidden" name="id" value={values.id} /> : null}

      <Section title={t('products.sections.basics')} open hasError={has('slug', 'sku', 'nameEn', 'nameAr')}>
        <Field label={t('products.slug')} field="slug" errors={errors} required hint={t('products.slugHint')}>
          <input
            name="slug"
            required
            defaultValue={values?.slug ?? ''}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            className={inputClass}
            dir="ltr"
          />
        </Field>
        <Field label={t('products.sku')} field="sku" errors={errors}>
          <input name="sku" defaultValue={values?.sku ?? ''} className={inputClass} dir="ltr" maxLength={60} />
        </Field>
        <Field label={t('products.nameEn')} field="nameEn" errors={errors} required>
          <input name="nameEn" required defaultValue={values?.name?.en ?? ''} className={inputClass} dir="ltr" maxLength={160} />
        </Field>
        <Field label={t('products.nameAr')} field="nameAr" errors={errors} required>
          <input name="nameAr" required defaultValue={values?.name?.ar ?? ''} className={inputClass} dir="rtl" maxLength={160} />
        </Field>
      </Section>

      <Section title={t('products.sections.pricing')} open hasError={has('price', 'discount', 'stock', 'status')}>
        <Field label={t('products.price')} field="price" errors={errors} required>
          <input
            name="price"
            type="number"
            min={0}
            step="0.01"
            required
            defaultValue={values?.price ?? 0}
            className={inputClass}
            dir="ltr"
          />
        </Field>
        {/* Stock is read-only on purpose: it moves only through an inventory
            adjustment, which writes a ledger row with a reason. */}
        <Field label={t('products.stock')} field="stock" hint={t('products.stockReadOnly')}>
          <div
            className="flex items-center justify-between rounded-xl border border-line bg-muted/40 px-3 py-2 text-sm"
            dir="ltr"
          >
            <span className="font-semibold text-ink">{values?.stock ?? 0}</span>
            <span className="text-[10px] uppercase tracking-wide text-ink-soft">{t('inventory.title')}</span>
          </div>
        </Field>
        <Field label={t('products.discount')} field="discount" errors={errors}>
          <input
            name="discount"
            type="number"
            min={0}
            max={100}
            step="0.5"
            defaultValue={values?.discount_percent ?? 0}
            className={inputClass}
            dir="ltr"
          />
        </Field>
        <Field label={t('products.status')} field="status" errors={errors}>
          <select name="status" defaultValue={values?.status ?? 'draft'} className={inputClass}>
            {PRODUCT_STATUSES_CLIENT.map((status) => (
              <option key={status} value={status}>
                {t(`products.status_${status}`)}
              </option>
            ))}
          </select>
        </Field>
      </Section>

      <Section
        title={t('products.sections.classification')}
        hasError={has('categoryId', 'subcategoryId', 'brandId')}
      >
        <Field label={t('products.category')} field="categoryId" errors={errors} required>
          <select name="categoryId" required defaultValue={values?.category_id ?? ''} className={inputClass}>
            <option value="">{t('products.categoryPlaceholder')}</option>
            {categories
              .filter((category) => !category.parent_id)
              .map((category) => (
                <option key={category.id} value={category.id}>
                  {name(category)}
                </option>
              ))}
          </select>
        </Field>
        <Field label={t('products.subcategory')} field="subcategoryId" errors={errors}>
          <select name="subcategoryId" defaultValue={values?.subcategory_id ?? ''} className={inputClass}>
            <option value="">{t('products.subcategoryPlaceholder')}</option>
            {categories
              .filter((category) => category.parent_id)
              .map((category) => (
                <option key={category.id} value={category.id}>
                  {name(category)}
                </option>
              ))}
          </select>
        </Field>
        <Field label={t('products.brand')} field="brandId" errors={errors}>
          <select name="brandId" defaultValue={values?.brand_id ?? ''} className={inputClass}>
            <option value="">{t('products.brandPlaceholder')}</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {name(brand)}
              </option>
            ))}
          </select>
        </Field>
      </Section>

      <Section title={t('products.sections.images')} hasError={has('images')}>
        <div className="sm:col-span-2">
          <Field label={t('products.images')} field="images" errors={errors} hint={t('products.imagesHint')}>
            <textarea
              name="images"
              defaultValue={(values?.images ?? []).join('\n')}
              className={`${inputClass} min-h-20 font-mono text-xs`}
              dir="ltr"
              placeholder="/products/example/1.jpg"
            />
          </Field>
        </div>
      </Section>

      <Section title={t('products.sections.specs')} hasError={has('summaryEn', 'summaryAr', 'descriptionEn', 'descriptionAr')}>
        <Field label={t('products.summaryEn')} field="summaryEn" errors={errors}>
          <input name="summaryEn" defaultValue={values?.summary?.en ?? ''} className={inputClass} dir="ltr" maxLength={400} />
        </Field>
        <Field label={t('products.summaryAr')} field="summaryAr" errors={errors}>
          <input name="summaryAr" defaultValue={values?.summary?.ar ?? ''} className={inputClass} dir="rtl" maxLength={400} />
        </Field>
        <Field label={t('products.descriptionEn')} field="descriptionEn" errors={errors}>
          <textarea
            name="descriptionEn"
            defaultValue={values?.description?.en ?? ''}
            className={`${inputClass} min-h-24`}
            dir="ltr"
            maxLength={4000}
          />
        </Field>
        <Field label={t('products.descriptionAr')} field="descriptionAr" errors={errors}>
          <textarea
            name="descriptionAr"
            defaultValue={values?.description?.ar ?? ''}
            className={`${inputClass} min-h-24`}
            dir="rtl"
            maxLength={4000}
          />
        </Field>
      </Section>

      <Section title={t('products.sections.flags')} hasError={has('isFeatured', 'isNew')}>
        <div className="flex flex-wrap gap-5 sm:col-span-2">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-soft">
            <input
              type="checkbox"
              name="isFeatured"
              defaultChecked={values?.is_featured}
              className="size-4 accent-[var(--color-brand,#1A00A8)]"
            />
            {t('products.featured')}
          </label>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-soft">
            <input
              type="checkbox"
              name="isNew"
              defaultChecked={values?.is_new}
              className="size-4 accent-[var(--color-brand,#1A00A8)]"
            />
            {t('products.isNew')}
          </label>
        </div>
      </Section>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="submit"
          name="intent"
          value="draft"
          disabled={pending}
          className="inline-flex items-center justify-center rounded-full border border-line px-5 py-2.5 text-sm font-semibold text-ink transition hover:border-brand/30 hover:text-brand disabled:cursor-not-allowed disabled:opacity-60"
        >
          {t('products.saveDraft')}
        </button>
        <button
          type="submit"
          name="intent"
          value="publish"
          disabled={pending}
          className="inline-flex items-center justify-center rounded-full bg-brand-fill px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-fill-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? t('form.saving') : t('products.savePublish')}
        </button>
        {state && !state.ok ? (
          <p role="alert" className="text-xs font-medium text-red-600">
            {t.has(`form.errors.${state.error}`) ? t(`form.errors.${state.error}`) : t('form.errors.failed')}
          </p>
        ) : null}
        {state?.ok ? (
          <p role="status" className="text-xs font-medium text-emerald-600">
            {t.has(`form.messages.${state.message}`) ? t(`form.messages.${state.message}`) : t('form.messages.saved')}
          </p>
        ) : null}
      </div>
    </form>
  )
}
