import { Resend } from 'resend'

/**
 * Emails (Resend or SMTP).
 * Env:
 *   RESEND_API_KEY - enables Resend sending
 *   EMAIL_FROM     - e.g. "Alpha Solutions <orders@alpha-eg.com>" (verified domain in Resend)
 *   ADMIN_ORDER_EMAIL - receives admin notifications
 * If not configured, sends are skipped (logged server-side in dev) so COD flow still works.
 * SMTP alternative: replace send() with nodemailer using SMTP_HOST/PORT/USER/PASS.
 */

function fromAddress() {
  return process.env.EMAIL_FROM?.trim() || 'Alpha Solutions <onboarding@resend.dev>'
}

export async function sendOrderEmails(input: { orderId: string; orderNumber: string; locale: 'en' | 'ar'; accessToken?: string }) {
  const key = process.env.RESEND_API_KEY?.trim()
  const admin = process.env.ADMIN_ORDER_EMAIL?.trim() || 'info@alpha-eg.com'
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://alpha-eg.com'
  const ar = input.locale === 'ar'
  const tokenQ = input.accessToken ? `?t=${encodeURIComponent(input.accessToken)}` : ''
  const subject = ar ? `تم استلام طلبك ${input.orderNumber}` : `We received your order ${input.orderNumber}`
  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0A0A0A">
      <h2 style="color:#1A00A8">${ar ? 'ألفا سوليوشنز' : 'Alpha Solutions'}</h2>
      <p>${ar ? 'شكرًا لك. تم استلام طلبك.' : 'Thank you. Your order has been received.'}</p>
      <p><strong>${ar ? 'رقم الطلب' : 'Order number'}:</strong> ${input.orderNumber}</p>
      <p><a href="${site}/${input.locale}/order-confirmation/${input.orderId}${tokenQ}">${ar ? 'عرض تفاصيل الطلب' : 'View order details'}</a></p>
      <p style="color:#555;font-size:12px">${ar ? 'للاستفسار: 01090665078 | واتساب 01203361381' : 'Questions: 01090665078 | WhatsApp 01203361381'}</p>
    </div>`
  if (!key) {
    console.info('[email:skipped]', subject, admin)
    return
  }
  const resend = new Resend(key)
  await resend.emails.send({ from: fromAddress(), to: [admin], subject: `[Admin] ${subject}`, html })
  // Customer email: would be sent if customer email is stored/passed; admin notified regardless.
}

export async function sendOrderStatusEmail(input: { to?: string | null; orderNumber: string; status: string; locale: 'en' | 'ar' }) {
  const key = process.env.RESEND_API_KEY?.trim()
  if (!key || !input.to) return
  const resend = new Resend(key)
  const ar = input.locale === 'ar'
  await resend.emails.send({
    from: fromAddress(),
    to: [input.to],
    subject: ar ? `تحديث الطلب ${input.orderNumber}` : `Order update ${input.orderNumber}`,
    html: `<p>${ar ? 'حالة طلبك' : 'Your order status'}: <strong>${input.status}</strong> (${input.orderNumber})</p>`,
  })
}
