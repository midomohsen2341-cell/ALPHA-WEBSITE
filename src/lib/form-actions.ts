'use server'

import { headers } from 'next/headers'
import { z } from 'zod'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'
import { checkRateLimit, hashIp } from '@/lib/rate-limit'

export type FormState = { ok: boolean; message: string }

async function clientKey(action: string): Promise<string> {
  const h = await headers()
  const fwd = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
  return `${action}:${await hashIp(fwd)}`
}

const newsletterSchema = z.object({
  email: z.string().trim().email().max(254),
  locale: z.enum(['en', 'ar']).default('en'),
})

export async function subscribeNewsletter(_prev: FormState | null, formData: FormData): Promise<FormState> {
  const parsed = newsletterSchema.safeParse({
    email: formData.get('email'),
    locale: formData.get('locale') || 'en',
  })
  if (!parsed.success) return { ok: false, message: 'invalid_email' }

  const rl = await checkRateLimit(await clientKey('newsletter'), { limit: 5, windowMs: 10 * 60 * 1000 })
  if (!rl.ok) return { ok: false, message: 'rate_limited' }

  if (!isSupabaseConfigured()) {
    // DB wiring exists; in local dev without credentials we accept validation/rate-limit path.
    return { ok: true, message: 'preview' }
  }

  try {
    const supabase = await createClient()
    const { error } = await supabase.from('newsletter_subscribers').upsert(
      {
        email: parsed.data.email.toLowerCase(),
        locale: parsed.data.locale,
        is_active: true,
        source: 'website',
      },
      { onConflict: 'email', ignoreDuplicates: false },
    )
    if (error) return { ok: false, message: 'db_error' }
    return { ok: true, message: 'subscribed' }
  } catch {
    return { ok: false, message: 'db_error' }
  }
}

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(30),
  email: z.string().trim().email().max(254).optional().or(z.literal('')),
  category: z.string().trim().max(80).optional().or(z.literal('')),
  message: z.string().trim().min(10).max(4000),
  locale: z.enum(['en', 'ar']).default('en'),
})

export async function submitSupportRequest(_prev: FormState | null, formData: FormData): Promise<FormState> {
  const rawEmail = (formData.get('email') as string | null) || ''
  const parsed = contactSchema.safeParse({
    name: formData.get('name'),
    phone: formData.get('phone'),
    email: rawEmail || undefined,
    category: formData.get('category') || undefined,
    message: formData.get('message'),
    locale: formData.get('locale') || 'en',
  })
  if (!parsed.success) return { ok: false, message: 'invalid' }

  const rl = await checkRateLimit(await clientKey('support'), { limit: 5, windowMs: 10 * 60 * 1000 })
  if (!rl.ok) return { ok: false, message: 'rate_limited' }

  if (!isSupabaseConfigured()) {
    return { ok: true, message: 'preview' }
  }

  try {
    const h = await headers()
    const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || ''
    const ip_hash = ip ? await hashIp(ip) : null
    const supabase = await createClient()
    const { error } = await supabase.from('contact_messages').insert({
      name: parsed.data.name,
      email: parsed.data.email || null,
      phone: parsed.data.phone,
      subject: parsed.data.category ? `Support: ${parsed.data.category}` : 'Support request',
      message: parsed.data.message,
      locale: parsed.data.locale,
      status: 'new',
      ip_hash,
    })
    if (error) return { ok: false, message: 'db_error' }
    return { ok: true, message: 'sent' }
  } catch {
    return { ok: false, message: 'db_error' }
  }
}
