import Image from 'next/image'
import { Link } from '@/i18n/navigation'
import { cx } from '@/lib/cx'

/**
 * The real Alpha Solutions artwork, exported by `npm run logo:build`.
 *
 * Theme handling is CSS-only: both the light and the dark cut are rendered and
 * `dark:` (driven by [data-theme] on <html>, set before first paint) shows the
 * right one. That means the logo is correct in the very first frame, with no
 * client state and no hydration mismatch.
 *
 * Sizing: the wrapper takes the size from `className` and the images follow it
 * (`h-full w-auto` for height-driven placements, `w-full h-auto` for
 * width-driven ones). The explicit width/height attributes are the file's real
 * pixel size, so the aspect ratio is reserved and nothing shifts while loading.
 */
export type LogoVariant = 'horizontal' | 'stacked' | 'mark' | 'wordmark'

type Files = { light: string; dark: string; white: string; width: number; height: number }

const FILES: Record<LogoVariant, Files> = {
  // mark 731px + 84px gap + wordmark 1297px = 2112 x 700
  horizontal: {
    light: '/logo-horizontal.png',
    dark: '/logo-horizontal-dark.png',
    white: '/logo-horizontal-white.png',
    width: 2112,
    height: 700,
  },
  stacked: {
    light: '/logo.png',
    dark: '/logo-dark.png',
    white: '/logo-white.png',
    width: 1593,
    height: 1800,
  },
  mark: {
    light: '/logo-mark.png',
    dark: '/logo-mark-dark.png',
    white: '/logo-wordmark.png',
    width: 1024,
    height: 980,
  },
  wordmark: {
    light: '/logo-wordmark.png',
    dark: '/logo-wordmark-dark.png',
    white: '/logo-wordmark.png',
    width: 1400,
    height: 423,
  },
}

const DEFAULT_SIZES: Record<LogoVariant, string> = {
  horizontal: '(min-width: 1024px) 220px, (min-width: 768px) 190px, 165px',
  stacked: '(min-width: 768px) 220px, 200px',
  mark: '64px',
  wordmark: '(min-width: 1024px) 320px, 240px',
}

type Props = {
  variant?: LogoVariant
  /** `auto` swaps with the theme; `white` is the single-colour cut for dark panels. */
  tone?: 'auto' | 'white'
  /** Which dimension the wrapper controls. */
  fit?: 'height' | 'width'
  className?: string
  href?: string | null
  priority?: boolean
  sizes?: string
  label?: string
}

export function Logo({
  variant = 'horizontal',
  tone = 'auto',
  fit = 'height',
  className,
  href = '/',
  priority = false,
  sizes,
  label = 'Alpha Solutions',
}: Props) {
  const files = FILES[variant]
  const imgClass = cx(
    'block shrink-0 select-none',
    fit === 'height' ? 'h-full w-auto' : 'h-auto w-full',
  )
  const sizing = sizes ?? DEFAULT_SIZES[variant]

  const content = (
    <span className={cx('inline-flex shrink-0 items-center', className)}>
      {tone === 'white' ? (
        <Image
          src={files.white}
          alt=""
          width={files.width}
          height={files.height}
          sizes={sizing}
          priority={priority}
          className={imgClass}
          draggable={false}
        />
      ) : (
        <>
          <Image
            src={files.light}
            alt=""
            width={files.width}
            height={files.height}
            sizes={sizing}
            priority={priority}
            className={cx(imgClass, 'dark:hidden')}
            draggable={false}
          />
          <Image
            src={files.dark}
            alt=""
            width={files.width}
            height={files.height}
            sizes={sizing}
            priority={priority}
            className={cx(imgClass, 'hidden dark:block')}
            draggable={false}
          />
        </>
      )}
    </span>
  )

  if (!href) return <span aria-label={label}>{content}</span>

  return (
    <Link href={href} aria-label={label} className="inline-flex shrink-0 items-center">
      {content}
    </Link>
  )
}
