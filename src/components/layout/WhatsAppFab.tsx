import { MessageCircle } from 'lucide-react'
import { site, whatsappLink } from '@/lib/site'

/** Floating WhatsApp button, always one tap away. */
export function WhatsAppFab() {
  return (
    <a
      href={whatsappLink()}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`WhatsApp ${site.whatsapp}`}
      className="fixed bottom-5 end-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#1FA855] px-4 py-3 text-sm font-semibold text-white shadow-[0_18px_35px_-18px_rgba(10,10,10,0.6)] transition hover:bg-[#178F47]"
    >
      <MessageCircle className="size-5" aria-hidden="true" />
      <span className="hidden sm:inline">WhatsApp</span>
    </a>
  )
}
