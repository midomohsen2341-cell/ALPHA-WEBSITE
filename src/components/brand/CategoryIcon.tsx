import {
  BatteryCharging,
  Cable,
  Camera,
  Fingerprint,
  KeyRound,
  Network,
  Radio,
  ScanBarcode,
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

export function CategoryIcon({ slug, className }: { slug: CategorySlug; className?: string }) {
  const Icon = icons[slug]
  return <Icon className={className} strokeWidth={1.5} aria-hidden="true" />
}
