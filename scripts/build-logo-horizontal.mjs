#!/usr/bin/env node
/**
 * Second stage of the logo build: compose the horizontal lockup (mark + wordmark
 * side by side) that the header, footer and invoice use.
 *
 * It runs after scripts/build-logo-assets.mjs and only reads the files that
 * stage already exported, so the artwork pipeline (alpha rebuild, shadow
 * removal, palette flattening) stays in one place.
 *
 * Geometry is chosen so nothing is upscaled:
 *   mark 980px tall -> 700px  (down)
 *   wordmark 423px tall -> 392px (down)
 *   wordmark height / lockup height = 56%, so at the desktop logo height of
 *   60px the wordmark block renders 33.6px tall (spec: at least 28px).
 *
 * Usage: npm run logo:build   (stage 1 then stage 2)
 */
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const ROOT = process.cwd()
const PUBLIC = path.join(ROOT, 'public')

/** Lockup height in px. */
const H = 700
/** Wordmark height in px (56% of H). */
const WORD_H = Math.round(H * 0.56)
/** Visual gap between mark and wordmark, in px. */
const GAP = Math.round(H * 0.12)

const read = (file) => {
  if (!fs.existsSync(file)) throw new Error(`missing input: ${file} (run stage 1 first)`)
  return fs.readFileSync(file)
}

/** Silhouette: keep the alpha channel, force every visible pixel to pure white. */
async function toWhite(pngBuffer) {
  const { data, info } = await sharp(pngBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue
    data[i] = 255
    data[i + 1] = 255
    data[i + 2] = 255
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png({ compressionLevel: 9, palette: false })
    .toBuffer()
}

async function compose(markFile, wordFile) {
  const mark = await sharp(read(markFile)).resize({ height: H }).png().toBuffer({ resolveWithObject: true })
  const word = await sharp(read(wordFile)).resize({ height: WORD_H }).png().toBuffer({ resolveWithObject: true })

  const width = mark.info.width + GAP + word.info.width
  const base = sharp({
    create: { width, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })

  const buffer = await base
    .composite([
      { input: mark.data, left: 0, top: Math.round((H - H) / 2) },
      { input: word.data, left: mark.info.width + GAP, top: Math.round((H - WORD_H) / 2) },
    ])
    .png({ compressionLevel: 9, palette: false })
    .toBuffer()

  return { buffer, width }
}

async function main() {
  const pairs = [
    ['logo-horizontal.png', 'logo-mark.png', 'logo-wordmark.png', false],
    ['logo-horizontal-dark.png', 'logo-mark-dark.png', 'logo-wordmark-dark.png', false],
    ['logo-horizontal-white.png', 'logo-mark.png', 'logo-wordmark.png', true],
  ]

  const created = []
  for (const [out, markFile, wordFile, white] of pairs) {
    const composed = await compose(path.join(PUBLIC, markFile), path.join(PUBLIC, wordFile))
    const buffer = white ? await toWhite(composed.buffer) : composed.buffer
    const dest = path.join(PUBLIC, out)
    fs.writeFileSync(dest, buffer)

    // Audit: corners transparent, and (for the white cut) a single colour.
    const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const corners = [0, (info.width - 1) * 4, (info.height - 1) * info.width * 4, (info.width * info.height - 1) * 4]
    const opaqueCorners = corners.filter((i) => data[i + 3] > 8).length
    const colours = new Set()
    let visible = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 250) continue
      visible++
      colours.add(`${data[i]},${data[i + 1]},${data[i + 2]}`)
    }
    if (opaqueCorners) throw new Error(`${out}: ${opaqueCorners} opaque corner(s)`)
    if (white && colours.size !== 1) throw new Error(`${out}: expected 1 colour, found ${colours.size}`)

    created.push({ out, bytes: buffer.length, width: info.width, height: info.height, colours: colours.size, visible })
  }

  console.log('horizontal lockups:')
  for (const item of created) {
    console.log(
      `  ${item.out.padEnd(28)} ${String(item.bytes).padStart(7)} B  ${item.width}x${item.height}  colours=${item.colours}  corners=transparent`,
    )
  }
  // The aspect ratio is asserted in src/lib/logo.ts; keep the numbers there in sync.
  console.log(`\nheight=${H} wordmark=${WORD_H} gap=${GAP} aspect=${(created[0].width / H).toFixed(4)}`)
}

main().catch((err) => {
  console.error('logo:horizontal failed:', err.message)
  process.exit(1)
})
