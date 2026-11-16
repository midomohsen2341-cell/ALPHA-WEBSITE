import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = searchParams.get('next') || '/en/account'
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/en/account'

  if (code) {
    try {
      const supabase = await createClient()
      await supabase.auth.exchangeCodeForSession(code)
    } catch {}
  }

  return NextResponse.redirect(`${origin}${safeNext}`)
}
