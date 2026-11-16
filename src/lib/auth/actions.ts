'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'
import { checkRateLimit, hashIp } from '@/lib/rate-limit'
import { headers } from 'next/headers'

export type AuthState = { ok: boolean; error?: string; message?: string }

async function rate(key: string) {
  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  return checkRateLimit(`${key}:${await hashIp(ip)}`, { limit: 8, windowMs: 10 * 60 * 1000 })
}

function siteUrl() {
  return process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:4886'
}

const signInSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  locale: z.enum(['en', 'ar']).default('en'),
  // Same-origin path only; anything else is ignored rather than followed.
  next: z
    .string()
    .max(300)
    .optional()
    .or(z.literal(''))
    .transform((value) => (value && value.startsWith('/') && !value.startsWith('//') ? value : '')),
})
const signUpSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(30).optional().or(z.literal('')),
  email: z.string().trim().email(),
  password: z.string().min(8).max(200),
  confirmPassword: z.string().min(8).max(200),
  locale: z.enum(['en', 'ar']).default('en'),
}).refine((v) => v.password === v.confirmPassword, { message: 'mismatch', path: ['confirmPassword'] })
const forgotSchema = z.object({ email: z.string().trim().email(), locale: z.enum(['en', 'ar']).default('en') })
const resetSchema = z.object({
  password: z.string().min(8).max(200),
  confirmPassword: z.string().min(8).max(200),
}).refine((v) => v.password === v.confirmPassword, { message: 'mismatch', path: ['confirmPassword'] })

export async function signInAction(_prev: AuthState | null, formData: FormData): Promise<AuthState> {
  if (!isSupabaseConfigured()) return { ok: false, error: 'config' }
  const rl = await rate('auth_signin')
  if (!rl.ok) return { ok: false, error: 'rate' }
  const parsed = signInSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: 'invalid' }
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password })
  if (error) return { ok: false, error: 'invalid' }
  redirect(parsed.data.next || `/${parsed.data.locale}/account`)
}

export async function signUpAction(_prev: AuthState | null, formData: FormData): Promise<AuthState> {
  if (!isSupabaseConfigured()) return { ok: false, error: 'config' }
  const rl = await rate('auth_signup')
  if (!rl.ok) return { ok: false, error: 'rate' }
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message === 'mismatch' ? 'mismatch' : (parsed.error.issues[0]?.path.includes('password') ? 'weakPassword' : 'invalidEmail')
    return { ok: false, error: msg }
  }
  const supabase = await createClient()
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${siteUrl()}/auth/callback?next=/${parsed.data.locale}/account`,
      data: { full_name: parsed.data.fullName, phone: parsed.data.phone || '' },
    },
  })
  if (error) return { ok: false, error: error.message.toLowerCase().includes('password') ? 'weakPassword' : 'generic' }
  return { ok: true, message: 'checkEmail' }
}

export async function signOutAction(locale: string = 'en') {
  if (isSupabaseConfigured()) {
    try { const supabase = await createClient(); await supabase.auth.signOut() } catch {}
  }
  redirect(`/${locale}/login?signedOut=1`)
}

export async function forgotPasswordAction(_prev: AuthState | null, formData: FormData): Promise<AuthState> {
  if (!isSupabaseConfigured()) return { ok: false, error: 'config' }
  const rl = await rate('auth_forgot')
  if (!rl.ok) return { ok: false, error: 'rate' }
  const parsed = forgotSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: 'invalidEmail' }
  const supabase = await createClient()
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${siteUrl()}/auth/callback?next=/${parsed.data.locale}/reset-password`,
  })
  // Always return success to avoid account enumeration.
  return { ok: true, message: 'checkEmail' }
}

export async function resetPasswordAction(_prev: AuthState | null, formData: FormData): Promise<AuthState> {
  if (!isSupabaseConfigured()) return { ok: false, error: 'config' }
  const parsed = resetSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message === 'mismatch' ? 'mismatch' : 'weakPassword' }
  const supabase = await createClient()
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })
  if (error) return { ok: false, error: 'generic' }
  const locale = String(formData.get('locale') || 'en')
  redirect(`/${locale}/account`)
}

export async function getCurrentUser() {
  if (!isSupabaseConfigured()) return null
  try {
    const supabase = await createClient()
    const { data } = await supabase.auth.getUser()
    return data.user || null
  } catch { return null }
}

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  locale: z.enum(['en', 'ar']).default('en'),
})
export async function updateProfileAction(_prev: AuthState | null, formData: FormData): Promise<AuthState> {
  if (!isSupabaseConfigured()) return { ok: false, error: 'config' }
  const parsed = profileSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: 'required' }
  const supabase = await createClient()
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) return { ok: false, error: 'invalid' }
  await supabase.auth.updateUser({ data: { full_name: parsed.data.fullName, phone: parsed.data.phone || '' } })
  await supabase.from('profiles').upsert({ id: u.user.id, full_name: parsed.data.fullName, phone: parsed.data.phone || null, email: u.user.email }, { onConflict: 'id' })
  revalidatePath(`/${parsed.data.locale}/account`)
  return { ok: true }
}

const addressSchema = z.object({
  id: z.string().uuid().optional().or(z.literal('')),
  label: z.string().trim().max(60).optional().or(z.literal('')),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(30),
  governorate: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(120),
  street: z.string().trim().min(3).max(240),
  building: z.string().trim().max(60).optional().or(z.literal('')),
  floor: z.string().trim().max(40).optional().or(z.literal('')),
  apartment: z.string().trim().max(40).optional().or(z.literal('')),
  isDefault: z.string().optional(),
  locale: z.enum(['en', 'ar']).default('en'),
})
export async function saveAddressAction(_prev: AuthState | null, formData: FormData): Promise<AuthState> {
  if (!isSupabaseConfigured()) return { ok: false, error: 'config' }
  const parsed = addressSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: 'required' }
  const supabase = await createClient()
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) return { ok: false, error: 'invalid' }
  const v = parsed.data
  const row = {
    user_id: u.user.id, label: v.label || null, full_name: v.fullName, phone: v.phone,
    governorate: v.governorate, city: v.city, street: v.street, building: v.building || null,
    floor: v.floor || null, apartment: v.apartment || null, is_default: v.isDefault === 'on' || v.isDefault === 'true',
  }
  if (row.is_default) await supabase.from('addresses').update({ is_default: false }).eq('user_id', u.user.id)
  if (v.id) await supabase.from('addresses').update(row).eq('id', v.id).eq('user_id', u.user.id)
  else await supabase.from('addresses').insert(row)
  revalidatePath(`/${v.locale}/account/addresses`)
  return { ok: true }
}

export async function deleteAddressAction(id: string, locale: string) {
  if (!isSupabaseConfigured()) return
  const supabase = await createClient()
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) return
  await supabase.from('addresses').delete().eq('id', id).eq('user_id', u.user.id)
  revalidatePath(`/${locale}/account/addresses`)
}
