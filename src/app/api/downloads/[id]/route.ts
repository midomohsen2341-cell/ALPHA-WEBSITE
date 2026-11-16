import { NextResponse } from 'next/server'
import { isDownloadId } from '@/lib/downloads/counter'
import { getDownloadFileById } from '@/lib/downloads/queries'
import { registerDownload } from '@/lib/downloads/register'

/**
 * GET /api/downloads/<id>
 *
 * The public download button points here instead of at the file. This route
 * resolves the file from the database, counts the download once per visitor and
 * window, then redirects to the stored URL. Unknown ids, inactive rows and
 * unsafe URLs return 404 — the browser is never redirected anywhere that was
 * not read from the database.
 */
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ id: string }> }

export async function GET(request: Request, { params }: Params) {
  const { id } = await params
  if (!isDownloadId(id)) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 })
  }

  const file = await getDownloadFileById(id)
  if (!file) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 })
  }

  await registerDownload(file.id)

  const target = new URL(file.fileUrl, request.url)
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return NextResponse.json({ error: 'not_found' }, { status: 404 })
  }
  return NextResponse.redirect(target, 302)
}
