import { Footer } from '@/components/layout/Footer'
import { Header } from '@/components/layout/Header'
import { WhatsAppFab } from '@/components/layout/WhatsAppFab'
import { getContactSettings } from '@/lib/contact/settings'

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  // The WhatsApp number comes from settings, with the documented default.
  const contact = await getContactSettings()

  return (
    <>
      <Header />
      <main id="main">{children}</main>
      <Footer />
      <WhatsAppFab number={contact.whatsapp} />
    </>
  )
}
