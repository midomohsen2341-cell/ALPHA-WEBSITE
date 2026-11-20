import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { getOrderById, getOrderByIdInternal } from '@/lib/commerce/actions'
import { getStaffAccess } from '@/lib/auth/staff-check'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { createAdminClient } from '@/lib/supabase/admin'
import { pick, formatPrice } from '@/lib/catalog'
import { PrintButton } from './PrintButton'

export const metadata: Metadata = { robots: { index: false, follow: false }, title: 'Invoice' }

async function getCompanySettings() {
  const defaults = {
    nameAr: 'ألفا سوليوشنز', nameEn: 'Alpha Solutions',
    hotline: '01090665078', whatsapp: '01203361381', email: 'info@alpha-eg.com',
    taxId: '', crNumber: '', warranty: '1 year',
  }
  if (!isSupabaseConfigured()) return defaults
  try {
    const admin = createAdminClient()
    const { data } = await admin.from('settings').select('key,value')
    const map = new Map((data || []).map((r: any) => [r.key, r.value]))
    const site = (map.get('site') || map.get('company') || {}) as Record<string, any>
    const commerce = (map.get('commerce') || {}) as Record<string, any>
    return {
      nameAr: site.nameAr || site.name_ar || defaults.nameAr,
      nameEn: site.nameEn || site.name_en || defaults.nameEn,
      hotline: site.hotline || defaults.hotline,
      whatsapp: site.whatsapp || defaults.whatsapp,
      email: site.email || defaults.email,
      taxId: site.taxId || site.tax_id || site.vat || commerce.taxId || '',
      crNumber: site.crNumber || site.cr_number || site.commercialRegister || '',
      warranty: site.warranty || commerce.warranty || defaults.warranty,
    }
  } catch { return defaults }
}

type OrderTranslator = Awaited<ReturnType<typeof getTranslations>>

/** Localized label for a stored order value, e.g. `cod` -> "Cash on delivery". */
function orderLabel(
  t: OrderTranslator,
  group: 'statuses' | 'paymentStatuses' | 'paymentMethods',
  value: unknown,
): string {
  const key = `${group}.${String(value)}`
  return t.has(key) ? t(key) : String(value)
}

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>
  searchParams: Promise<{ t?: string }>
}) {
  const { locale, id } = await params
  const { t: token } = await searchParams
  setRequestLocale(locale)
  let data = await getOrderById(id, { token: token || null, allowOwner: true })
  if (!data) {
    // Staff may print any invoice from the dashboard; the role is checked with
    // the user's own session before the internal (service-role) read.
    const access = await getStaffAccess()
    if (access.status === 'ok') data = await getOrderByIdInternal(id)
  }
  if (!data) notFound()
  const { order, items } = data as any
  const co = await getCompanySettings()
  const ar = locale === 'ar'
  const dir = ar ? 'rtl' : 'ltr'
  const date = new Date(order.created_at).toLocaleString(ar ? 'ar-EG' : 'en-GB')
  const tOrder = await getTranslations({ locale, namespace: 'order' })
  // Order status and payment status are reported as two separate fields, and the
  // payment method is shown by name instead of the stored code (e.g. "cod").
  // Unknown values fall back to the stored column so an invoice never breaks.
  const orderStatusLabel = orderLabel(tOrder, 'statuses', order.status)
  const paymentStatusLabel = orderLabel(tOrder, 'paymentStatuses', order.payment_status)
  const paymentMethodLabel = orderLabel(tOrder, 'paymentMethods', order.payment_method)

  return (
    <div className="invoice-root" dir={dir} lang={locale}>
      <style>{`
        .invoice-root{--brand:#1A00A8;--ink:#0A0A0A;--line:#e5e7eb;color-scheme:light;margin:0;background:#f5f5f7;color:var(--ink);font-family:${ar ? "'Cairo'" : "'Inter'"},'Cairo','Inter',sans-serif;min-height:100dvh;padding:1px 0}
        .invoice-root *{box-sizing:border-box}
        .invoice-root .sheet{max-width:210mm;min-height:297mm;margin:16px auto;background:#fff;padding:18mm 16mm;box-shadow:0 8px 30px rgba(10,10,10,.08)}
        .invoice-root .top{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;border-bottom:2px solid var(--brand);padding-bottom:12px}
        .invoice-root .brand{font-size:22px;font-weight:700;color:var(--brand)}
        .invoice-root .muted{color:#555;font-size:12px}
        .invoice-root h1{margin:0;font-size:20px}
        .invoice-root table{width:100%;border-collapse:collapse;margin-top:16px;font-size:13px}
        .invoice-root th,.invoice-root td{border-bottom:1px solid var(--line);padding:8px 6px;text-align:${ar ? 'right' : 'left'};vertical-align:top}
        .invoice-root th{color:#333;font-weight:600;background:#fafafa}
        .invoice-root .num{text-align:${ar ? 'left' : 'right'};white-space:nowrap}
        .invoice-root .totals{margin-top:12px;margin-${ar ? 'right' : 'left'}:auto;width:min(320px,100%);font-size:13px}
        .invoice-root .totals div{display:flex;justify-content:space-between;padding:4px 0}
        .invoice-root .grand{font-size:16px;font-weight:700;color:var(--brand);border-top:2px solid var(--line);margin-top:6px;padding-top:8px}
        .invoice-root .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:14px;font-size:13px}
        .invoice-root .box{border:1px solid var(--line);border-radius:10px;padding:10px}
        .invoice-root .seal{margin-top:18px;display:inline-flex;align-items:center;gap:10px;border:2px dashed var(--brand);color:var(--brand);padding:10px 14px;border-radius:999px;font-weight:700;font-size:13px}
        .invoice-root .actions{max-width:210mm;margin:12px auto;display:flex;gap:8px;justify-content:flex-end}
        .invoice-root .btn{background:var(--brand);color:#fff;border:0;border-radius:999px;padding:10px 16px;font:inherit;cursor:pointer}
        @media print{body{background:#fff;color-scheme:light}.invoice-root{background:#fff;color-scheme:light}.invoice-root .sheet{margin:0;box-shadow:none}.invoice-root .actions{display:none}}
      `}</style>
      <div className="actions"><PrintButton label={ar ? 'طباعة / حفظ PDF' : 'Print / Save PDF'} /></div>
      <div className="sheet">
          {/* eslint-disable-next-line @next/next/no-img-element -- printable invoice, plain img keeps the static export light */}
          <img src="/logo-horizontal.png" alt="Alpha Solutions" height={56} width={169} style={{height:56,width:"auto"}} />
        <div className="top">
            <div>
              <div className="brand">{ar ? co.nameAr : co.nameEn}</div>
              <div className="muted" dir="ltr">{co.hotline} · WhatsApp {co.whatsapp}</div>
              <div className="muted" dir="ltr">{co.email}</div>
              {co.taxId ? <div className="muted">{ar ? 'الرقم الضريبي' : 'Tax ID'}: <span dir="ltr">{co.taxId}</span></div> : null}
              {co.crNumber ? <div className="muted">{ar ? 'السجل التجاري' : 'CR No.'}: <span dir="ltr">{co.crNumber}</span></div> : null}
            </div>
            <div style={{ textAlign: ar ? 'left' : 'right' }}>
              <h1>{ar ? 'فاتورة' : 'Invoice'}</h1>
              <div className="muted">{order.order_number}</div>
              <div className="muted" dir="ltr">{date}</div>
              <div className="muted">{ar ? 'حالة الطلب' : 'Order status'}: {orderStatusLabel}</div>
              <div className="muted">{ar ? 'حالة الدفع' : 'Payment status'}: {paymentStatusLabel}</div>
            </div>
          </div>

          <div className="grid">
            <div className="box"><strong>{ar ? 'العميل' : 'Bill to'}</strong><div>{order.customer_name}</div><div dir="ltr">{order.customer_phone}</div>{order.customer_email ? <div dir="ltr">{order.customer_email}</div> : null}</div>
            <div className="box"><strong>{ar ? 'الشحن' : 'Ship to'}</strong><div>{order.street}</div><div>{order.area ? `${order.area}, ` : ''}{order.city}, {order.governorate}</div><div>{ar ? 'طريقة الدفع' : 'Payment method'}: {paymentMethodLabel}</div></div>
          </div>

          <table>
            <thead><tr><th>{ar ? 'الصنف' : 'Item'}</th><th className="num">{ar ? 'الكمية' : 'Qty'}</th><th className="num">{ar ? 'السعر' : 'Unit'}</th><th className="num">{ar ? 'الإجمالي' : 'Total'}</th></tr></thead>
            <tbody>
              {(items as any[]).map((it) => (
                <tr key={it.id}><td>{typeof it.name === 'object' ? pick(it.name, locale) : it.name}{it.sku ? <div className="muted" dir="ltr">{it.sku}</div> : null}</td><td className="num">{it.quantity}</td><td className="num">{formatPrice(Number(it.unit_price), locale)}</td><td className="num">{formatPrice(Number(it.line_total), locale)}</td></tr>
              ))}
            </tbody>
          </table>

          <div className="totals">
            <div><span>{ar ? 'المجموع الفرعي' : 'Subtotal'}</span><span>{formatPrice(Number(order.subtotal), locale)}</span></div>
            {Number(order.discount_amount) > 0 ? <div><span>{ar ? 'الخصم' : 'Discount'}</span><span>-{formatPrice(Number(order.discount_amount), locale)}</span></div> : null}
            <div><span>{ar ? 'الشحن' : 'Shipping'}</span><span>{Number(order.shipping_cost) === 0 ? (ar ? 'مجاني' : 'Free') : formatPrice(Number(order.shipping_cost), locale)}</span></div>
            <div className="grand"><span>{ar ? 'الإجمالي' : 'Total'}</span><span>{formatPrice(Number(order.total), locale)}</span></div>
          </div>

          <div className="seal">🛡 {ar ? `ضمان ${co.warranty === '1 year' ? 'سنة واحدة' : co.warranty}` : `${co.warranty} warranty`}</div>
          <p className="muted" style={{ marginTop: 16 }}>{ar ? 'الأسعار بالجنيه المصري ما لم يُذكر غير ذلك. هذه فاتورة إلكترونية صادرة من ألفا سوليوشنز.' : 'Prices are in EGP unless stated otherwise. This is an electronic invoice issued by Alpha Solutions.'}</p>
        </div>
    </div>
  )
}
