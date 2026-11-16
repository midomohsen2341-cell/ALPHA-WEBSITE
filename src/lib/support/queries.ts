import { cache } from 'react'
import { createClient } from '@supabase/supabase-js'
import type { LocalizedText } from '@/lib/catalog'
import { localizedField } from '@/lib/blog/utils'
import { getFaqs } from '@/lib/data'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/supabase/config'

/**
 * Support FAQs.
 *
 * `faqs` is publicly readable for active rows, so the support page reads it with
 * a cookie-less anon client (no `cookies()`, so the page does not turn dynamic).
 * When the table is empty or unreachable the bundled FAQ content is used, so the
 * page never renders an empty accordion.
 */

export type SupportFaq = { question: LocalizedText; answer: LocalizedText }

type FaqRow = { question: unknown; answer: unknown }

function localizedText(value: unknown): LocalizedText {
  return { en: localizedField(value, 'en'), ar: localizedField(value, 'ar') }
}

export const getSupportFaqs = cache(async (): Promise<SupportFaq[]> => {
  const fallback = await getFaqs()
  if (!isSupabaseConfigured()) return fallback
  try {
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await supabase
      .from('faqs')
      .select('question,answer,sort_order,is_active')
      .eq('is_active', true)
      .order('sort_order')
    if (error || !Array.isArray(data) || data.length === 0) return fallback
    const rows = (data as FaqRow[])
      .map((row) => ({ question: localizedText(row.question), answer: localizedText(row.answer) }))
      .filter((faq) => (faq.question.en || faq.question.ar) && (faq.answer.en || faq.answer.ar))
    return rows.length > 0 ? rows : fallback
  } catch {
    return fallback
  }
})
