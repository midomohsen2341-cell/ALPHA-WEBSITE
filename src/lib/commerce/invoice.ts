import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

type InvoiceItem = { name: string; qty: number; unit: number; total: number }
type InvoiceOrder = {
  orderNumber: string
  date: string
  locale: 'en' | 'ar'
  customer: { name: string; phone: string; email?: string | null }
  shipping: { governorate: string; city: string; street: string }
  payment: string
  status: string
  subtotal: number
  discount: number
  shippingCost: number
  total: number
  currency: string
  items: InvoiceItem[]
}

/** Generates a simple invoice PDF. Arabic labels included as transliterated/Latin-friendly text in this build;
 * for full Arabic shaping in PDF, embed an Arabic-capable font in a future iteration. */
export async function generateInvoicePdf(order: InvoiceOrder): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([595.28, 841.89]) // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const { height } = page.getSize()
  let y = height - 50
  const line = (text: string, opts?: { size?: number; f?: typeof font; color?: ReturnType<typeof rgb> }) => {
    page.drawText(text, { x: 50, y, size: opts?.size ?? 11, font: opts?.f ?? font, color: opts?.color ?? rgb(0.04, 0.04, 0.04) })
    y -= (opts?.size ?? 11) + 6
  }

  const ar = order.locale === 'ar'
  line(ar ? 'Alpha Solutions - فاتورة / Invoice' : 'Alpha Solutions - Invoice', { size: 18, f: bold, color: rgb(0.1, 0, 0.66) })
  line(`${ar ? 'رقم الطلب / Order' : 'Order'}: ${order.orderNumber}`, { f: bold })
  line(`${ar ? 'التاريخ / Date' : 'Date'}: ${order.date}`)
  line(`${ar ? 'الحالة / Status' : 'Status'}: ${order.status}   ${ar ? 'الدفع / Payment' : 'Payment'}: ${order.payment}`)
  y -= 8
  line(`${ar ? 'العميل / Customer' : 'Customer'}: ${order.customer.name}`)
  line(`${order.customer.phone}${order.customer.email ? ` | ${order.customer.email}` : ''}`, { size: 10, color: rgb(0.3, 0.3, 0.3) })
  line(`${ar ? 'الشحن / Ship to' : 'Ship to'}: ${order.shipping.street}, ${order.shipping.city}, ${order.shipping.governorate}`, { size: 10 })
  y -= 10
  line(ar ? 'المنتجات / Items' : 'Items', { f: bold })
  y -= 2
  for (const it of order.items) {
    const name = it.name.length > 55 ? it.name.slice(0, 52) + '...' : it.name
    line(`${name}  x${it.qty}  —  ${it.total.toFixed(2)} ${order.currency}`, { size: 10 })
    if (y < 120) break
  }
  y -= 8
  line(`${ar ? 'المجموع الفرعي / Subtotal' : 'Subtotal'}: ${order.subtotal.toFixed(2)} ${order.currency}`)
  if (order.discount > 0) line(`${ar ? 'خصم / Discount' : 'Discount'}: -${order.discount.toFixed(2)} ${order.currency}`)
  line(`${ar ? 'الشحن / Shipping' : 'Shipping'}: ${order.shippingCost.toFixed(2)} ${order.currency}`)
  line(`${ar ? 'الإجمالي / Total' : 'Total'}: ${order.total.toFixed(2)} ${order.currency}`, { size: 13, f: bold, color: rgb(0.1, 0, 0.66) })
  y -= 10
  line('Alpha Solutions | 01090665078 | 01203361381 (WhatsApp) | info@alpha-eg.com', { size: 9, color: rgb(0.4, 0.4, 0.4) })
  return pdf.save()
}
