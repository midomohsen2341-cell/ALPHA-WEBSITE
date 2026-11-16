import { cache } from 'react'
import { createClient } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/supabase/config'
import { localizedField } from '@/lib/blog/utils'

/**
 * Public document library.
 *
 * `downloads` is publicly readable for active rows, so the read uses a
 * cookie-less anon client. A missing table, empty result or bad URL yields an
 * empty list: the page then offers to send the document on request instead of
 * showing a broken download.
 */

export type DownloadItem = {
  id: string
  title: string
  description: string
  /** Absolute or root-relative URL, or null when the stored value is unusable. */
  fileUrl: string | null
  fileType: string | null
  fileSizeBytes: number | null
}

type DownloadRow = {
  id: string
  title: unknown
  description: unknown
  file_url: string | null
  file_type: string | null
  file_size_bytes: number | null
  sort_order?: number | null
  is_active?: boolean | null
}

/** Only http(s) and root-relative links are handed to the browser. */
export function safeFileUrl(raw: string | null | undefined): string | null {
  const value = raw?.trim()
  if (!value) return null
  if (/^https?:\/\//i.test(value)) return value
  if (value.startsWith('/') && !value.startsWith('//')) return value
  return null
}

/** Human-readable size; null when the size is unknown or nonsensical. */
export function formatFileSize(bytes: number | null | undefined): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return null
  const kb = bytes / 1024
  if (kb < 1024) return `${Math.max(1, Math.round(kb))} KB`
  const mb = kb / 1024
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`
}

/** One active document by row id, for the counting redirect route. */
export const getDownloadFileById = cache(
  async (id: string): Promise<{ id: string; fileUrl: string } | null> => {
    if (!isSupabaseConfigured() || !id) return null
    try {
      const supabase = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const { data, error } = await supabase
        .from('downloads')
        .select('id,file_url,is_active')
        .eq('id', id)
        .eq('is_active', true)
        .maybeSingle()
      if (error || !data) return null
      const row = data as { id: string; file_url: string | null }
      const fileUrl = safeFileUrl(row.file_url)
      return fileUrl ? { id: row.id, fileUrl } : null
    } catch {
      return null
    }
  },
)

export const getDownloads = cache(async (locale: string): Promise<DownloadItem[]> => {
  if (!isSupabaseConfigured()) return []
  try {
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await supabase
      .from('downloads')
      .select('id,title,description,file_url,file_type,file_size_bytes,sort_order,is_active')
      .eq('is_active', true)
      .order('sort_order')
    if (error || !Array.isArray(data)) return []
    return (data as DownloadRow[])
      .map((row) => ({
        id: row.id,
        title: localizedField(row.title, locale),
        description: localizedField(row.description, locale),
        fileUrl: safeFileUrl(row.file_url),
        fileType: row.file_type?.trim().toLowerCase() || null,
        fileSizeBytes: typeof row.file_size_bytes === 'number' ? row.file_size_bytes : null,
      }))
      .filter((item) => item.title.length > 0)
  } catch {
    return []
  }
})
