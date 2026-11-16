import { NextResponse } from 'next/server'
import { verifyOrderAccessToken } from '@/lib/commerce/order-access'
import { getOrderByIdInternal } from '@/lib/commerce/actions'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const url = new URL(req.url)
  const token = url.searchParams.get('t')
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:4886'

  let authorized = token ? verifyOrderAccessToken(id, token) : false
  if (!authorized && isSupabaseConfigured()) {
    try {
      const data = await getOrderByIdInternal(id)
      if (data?.order?.user_id) {
        const supabase = await createClient()
        const { data: u } = await supabase.auth.getUser()
        if (u.user && u.user.id === data.order.user_id) authorized = true
      }
    } catch {}
  }
  if (!authorized) return NextResponse.json({ error: 'not_found' }, { status: 404 })

  const locale = 'en'
  return NextResponse.redirect(`${site}/${locale}/invoice/${id}?t=${encodeURIComponent(token || '')}`, 302)
}
