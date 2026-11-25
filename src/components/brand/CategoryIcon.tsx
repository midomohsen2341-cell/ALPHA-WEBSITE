import {
  BatteryCharging,
  Cable,
  Camera,
  Fingerprint,
  KeyRound,
  Network,
  Radio,
  ScanBarcode,
  Shapes,
  Speaker,
  Video,
  type LucideIcon,
} from 'lucide-react'
import type { CategorySlug } from '@/lib/catalog'

const icons: Record<CategorySlug, LucideIcon> = {
  surveillance: Camera,
  networks: Network,
  intercoms: Video,
  pos: ScanBarcode,
  attendance: Fingerprint,
  'access-control': KeyRound,
  sound: Speaker,
  communication: Radio,
  ups: BatteryCharging,
  accessories: Cable,
}

/** Shown for a category slug this map does not know (a new database row). */
export const FALLBACK_CATEGORY_ICON: LucideIcon = Shapes

export function CategoryIcon({ slug, className }: { slug: string; className?: string }) {
  // The slug can come straight from the database, so it is a plain string here:
  // a row with a slug this map has never seen must still draw something.
  const Icon = icons[slug as CategorySlug] ?? FALLBACK_CATEGORY_ICON
  return <Icon className={className} strokeWidth={1.5} aria-hidden="true" />
}
