import Image from 'next/image'
import { cx } from '@/lib/cx'

type Props = {
  name: string
  /** Public path such as `/brands/ezviz.png`, or null when no artwork exists. */
  logoPath?: string | null
  className?: string
}

/**
 * One brand tile for the marquee and the about page.
 *
 * Logos arrive as JPG/PNG with a white background, so every tile gets a white
 * card: in dark mode a transparent-background file would otherwise sit
 * invisible and a white JPG would look cut out. A brand without artwork
 * (`logoPath: null`) falls back to a branded letter avatar instead of an
 * `<img>` pointing at a missing file.
 */
export function BrandLogo({ name, logoPath, className }: Props) {
  return (
    <span
      className={cx(
        'flex h-full w-full items-center justify-center rounded-lg bg-white p-2 dark:bg-white',
        className,
      )}
    >
      {logoPath ? (
        <Image
          src={logoPath}
          alt={name}
          width={160}
          height={48}
          sizes="160px"
          className="max-h-full w-auto max-w-full object-contain"
        />
      ) : (
        <>
          <span
            aria-hidden="true"
            className="grid size-8 place-items-center rounded-full bg-brand-fill text-[13px] font-bold uppercase leading-none text-white"
          >
            {name.trim().charAt(0)}
          </span>
          <span className="sr-only">{name}</span>
        </>
      )}
    </span>
  )
}
