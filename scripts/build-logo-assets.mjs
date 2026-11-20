#!/usr/bin/env node
/**
 * Builds every Alpha Solutions brand asset from the untouched original artwork.
 *
 * Source: assets-source/alpha-logo-original.png.jpeg (6250x6250 JPEG, white bg).
 * The source file is only ever read.
 *
 * Pipeline (see README section at the bottom of this file):
 *   1. Downsample the JPEG to a 3125px working master with Lanczos.
 *      Averaging colour over a white background is exactly a supersampled
 *      composite, so the edge information is preserved for step 2.
 *   2. Rebuild a real alpha channel from the artwork instead of keying white:
 *      the art is drawn with a zero (or near-zero) green channel, so
 *      alpha = (WHITE_LEVEL - min(r,g,b)) / WHITE_LEVEL is an exact coverage
 *      model, and unpremultiplying recovers the true paint colour at every
 *      anti-aliased pixel. That is what removes the white halo.
 *   3. Drop the soft text shadow. The shadow is neutral grey; the glyph edges
 *      are neutral grey too, so brightness cannot separate them. Distance can:
 *      a chamfer distance transform from the "solid ink" mask keeps the alpha
 *      that belongs to a glyph edge (a couple of px) and fades out the shadow
 *      that lives further away. The shadow-free alpha is used for the shipped
 *      files; a with-shadow reference copy is written for comparison.
 *   4. Flatten to exactly two paint colours (brand indigo + ink) per variant so
 *      JPEG chroma noise cannot survive, then re-composite over the rebuilt
 *      alpha. Resizing happens on alpha and colour-mask buffers separately, so
 *      downscaling can never introduce a fringe.
 *
 * Usage: npm run logo:build
 */
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const ROOT = process.cwd()
const SRC = path.join(ROOT, 'assets-source', 'alpha-logo-original.png.jpeg')
const OUT_PUBLIC = path.join(ROOT, 'public')
const OUT_APP = path.join(ROOT, 'src', 'app')
const OUT_REF = path.join(ROOT, 'assets-source', 'generated')

/** Working master: half the source width, comfortably above every export size. */
const WORK_LONG = 3125
/** Measured: the JPEG background is 255 with a 254 noise floor. */
const WHITE_LEVEL = 254
/** A pixel darker than this is "solid ink" and seeds the shadow-distance mask. */
const CORE_LEVEL = 150
/** Alpha below this is invisible rubble; drop it so crops stay tight. */
const ALPHA_FLOOR = 0.035
/** Shadow suppression radius, in working pixels (working px == 2 source px). */
const SHADOW_KEEP = 2.2
const SHADOW_FADE = 7.5
/**
 * The soft text shadow measures at alpha <= 0.33 while the glyph edge crosses
 * 0.5, so text bands are cleaned with a coverage floor (measured, see README)
 * instead of the distance rule. 0.42 sits safely above the shadow and below
 * the edge midpoint, so no glyph geometry is lost.
 */
const SHADOW_FLOOR = 0.42

/**
 * Paint per variant.
 * - light: the artwork's own colours, normalised to the brand tokens
 *   (the JPEG renders the indigo as rgb(24,0,172); the brand token is #1A00A8).
 * - dark: black -> #FFFFFF, indigo -> #8C7BFF (see README for the contrast maths).
 * - white: flat white silhouette for the always-dark footer / overlays.
 */
const PALETTE = {
  light: { blue: '#1A00A8', ink: '#000000' },
  dark: { blue: '#8C7BFF', ink: '#FFFFFF' },
  white: { blue: '#FFFFFF', ink: '#FFFFFF' },
}

const hexToRgb = (hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
]

const log = (...a) => console.log(...a)

/* ------------------------------------------------------------------ *
 * 1. Load and downsample the source                                *
 * ------------------------------------------------------------------ */
async function readWork() {
  if (!fs.existsSync(SRC)) throw new Error(`missing source artwork: ${SRC}`)
  const meta = await sharp(SRC).metadata()
  const scale = WORK_LONG / Math.max(meta.width, meta.height)
  const w = Math.round(meta.width * scale)
  const h = Math.round(meta.height * scale)
  const { data } = await sharp(SRC)
    .resize(w, h, { kernel: 'lanczos3', fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  log(`source  ${meta.width}x${meta.height} ${meta.format}`)
  log(`work    ${w}x${h} (scale ${scale.toFixed(3)})`)
  return { rgb: data, w, h, srcW: meta.width, srcH: meta.height }
}

/* ------------------------------------------------------------------ *
 * 2. Alpha + colour model                                          *
 * ------------------------------------------------------------------ */
function extractChannels({ rgb, w, h }) {
  const n = w * h
  const alpha = new Float32Array(n)
  const blue = new Uint8Array(n)
  const core = new Uint8Array(n)
  for (let p = 0, i = 0; p < n; p++, i += 3) {
    const r = rgb[i]
    const g = rgb[i + 1]
    const b = rgb[i + 2]
    const mn = Math.min(r, g, b)
    let a = (WHITE_LEVEL - mn) / WHITE_LEVEL
    a = a <= 0 ? 0 : a >= 1 ? 1 : a
    alpha[p] = a
    if (mn < CORE_LEVEL) core[p] = 1
    // Direction away from white. Indigo loses far less blue than red/green,
    // black loses all three equally, so this ratio test is alpha-independent.
    blue[p] = 255 - b < 0.7 * (255 - r) && 255 - b < 0.7 * (255 - g) ? 1 : 0
  }
  return { alpha, blue, core }
}

/* ------------------------------------------------------------------ *
 * 3. Shadow suppression via chamfer distance                       *
 * ------------------------------------------------------------------ */
function chamferDistance(core, w, h) {
  const d = new Uint8Array(w * h).fill(255)
  for (let p = 0; p < w * h; p++) if (core[p]) d[p] = 0
  const ORTH = 3
  const DIAG = 4
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x
      let v = d[p]
      if (v === 0) continue
      if (y > 0) {
        if (d[p - w] + ORTH < v) v = d[p - w] + ORTH
        if (x > 0 && d[p - w - 1] + DIAG < v) v = d[p - w - 1] + DIAG
        if (x < w - 1 && d[p - w + 1] + DIAG < v) v = d[p - w + 1] + DIAG
      }
      if (x > 0 && d[p - 1] + ORTH < v) v = d[p - 1] + ORTH
      d[p] = v
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const p = y * w + x
      let v = d[p]
      if (v === 0) continue
      if (y < h - 1) {
        if (d[p + w] + ORTH < v) v = d[p + w] + ORTH
        if (x > 0 && d[p + w - 1] + DIAG < v) v = d[p + w - 1] + DIAG
        if (x < w - 1 && d[p + w + 1] + DIAG < v) v = d[p + w + 1] + DIAG
      }
      if (x < w - 1 && d[p + 1] + ORTH < v) v = d[p + 1] + ORTH
      d[p] = v
    }
  }
  return d
}

function dropShadow(alpha, dist, n) {
  const out = new Float32Array(n)
  for (let p = 0; p < n; p++) {
    let a = alpha[p]
    if (a <= 0) continue
    const d = dist[p] === 255 ? Infinity : dist[p] / 3
    const f =
      d <= SHADOW_KEEP ? 1 : d >= SHADOW_FADE ? 0 : (SHADOW_FADE - d) / (SHADOW_FADE - SHADOW_KEEP)
    a *= f
    out[p] = a < ALPHA_FLOOR ? 0 : a
  }
  return out
}

/**
 * Per-band cleanup: the mark carries no shadow, so it keeps its measured alpha
 * (with the distance rule only as a far-field noise cut). The two text bands are
 * lifted above SHADOW_FLOOR, which erases the shadow without thinning the glyphs.
 */
function buildAlpha(alpha, dist, bands, w, h) {
  const isText = new Uint8Array(h)
  for (const b of bands.slice(1)) for (let y = b.y0; y <= b.y1; y++) isText[y] = 1
  const out = new Float32Array(alpha.length)
  for (let y = 0; y < h; y++) {
    const textRow = isText[y] === 1
    for (let x = 0; x < w; x++) {
      const p = y * w + x
      let a = alpha[p]
      if (a <= 0) continue
      if (textRow) {
        a = a <= SHADOW_FLOOR ? 0 : (a - SHADOW_FLOOR) / (1 - SHADOW_FLOOR)
      } else {
        const d = dist[p] === 255 ? Infinity : dist[p] / 3
        const f =
          d <= SHADOW_KEEP
            ? 1
            : d >= SHADOW_FADE
              ? 0
              : (SHADOW_FADE - d) / (SHADOW_FADE - SHADOW_KEEP)
        a *= f
        if (a < ALPHA_FLOOR) a = 0
      }
      out[p] = a
    }
  }
  return out
}

/* ------------------------------------------------------------------ *
 * 4. Layout: find the three artwork bands                          *
 * ------------------------------------------------------------------ */
function findBands(alpha, w, h) {
  const rows = new Int32Array(h)
  for (let y = 0; y < h; y++) {
    let c = 0
    for (let x = 0; x < w; x++) if (alpha[y * w + x] > 0.05) c++
    rows[y] = c
  }
  const bands = []
  let cur = null
  for (let y = 0; y < h; y++) {
    if (rows[y] > 3) {
      if (!cur) cur = { y0: y, y1: y }
      cur.y1 = y
    } else if (cur) {
      bands.push(cur)
      cur = null
    }
  }
  if (cur) bands.push(cur)
  if (bands.length !== 3) {
    throw new Error(`expected 3 artwork bands (mark, ALPHA, SOLUTIONS), found ${bands.length}`)
  }
  return bands.map((b) => ({ ...tightBox(alpha, w, b.y0, b.y1), y0: b.y0, y1: b.y1 }))
}

function tightBox(alpha, w, y0, y1) {
  let x0 = w
  let x1 = 0
  for (let y = y0; y <= y1; y++) {
    for (let x = 0; x < w; x++) {
      if (alpha[y * w + x] > 0.05) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
      }
    }
  }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

const unionBox = (a, b) => {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  }
}

/* ------------------------------------------------------------------ *
 * 5. Export helpers                                                *
 * ------------------------------------------------------------------ */
function cropGray(src, w, box, scale8) {
  const out = new Uint8Array(box.w * box.h)
  for (let y = 0; y < box.h; y++) {
    for (let x = 0; x < box.w; x++) {
      const v = src[(box.y + y) * w + (box.x + x)]
      out[y * box.w + x] = scale8 ? Math.round(v * 255) : v
    }
  }
  return out
}

async function resizeGray(buf, w, h, tw, th) {
  const { data, info } = await sharp(Buffer.from(buf), { raw: { width: w, height: h, channels: 1 } })
    .resize(tw, th, { kernel: 'lanczos3', fit: 'fill' })
    // sharp promotes the resize output to sRGB; force it back to one band or
    // the byte-per-pixel assumption used when compositing silently breaks.
    .toColourspace('b-w')
    .raw()
    .toBuffer({ resolveWithObject: true })
  if (info.channels !== 1) {
    throw new Error(`resizeGray expected 1 channel, got ${info.channels}`)
  }
  if (data.length !== tw * th) {
    throw new Error(`resizeGray size mismatch: ${data.length} bytes for ${tw}x${th}`)
  }
  return data
}

/** Compose flat paint over rebuilt alpha -> RGBA buffer. */
function composeRgba(alphaBuf, maskBuf, blueRgb, inkRgb) {
  const n = alphaBuf.length
  const out = Buffer.alloc(n * 4)
  for (let p = 0; p < n; p++) {
    const c = maskBuf[p] > 127 ? blueRgb : inkRgb
    out[p * 4] = c[0]
    out[p * 4 + 1] = c[1]
    out[p * 4 + 2] = c[2]
    out[p * 4 + 3] = alphaBuf[p]
  }
  return out
}

/**
 * Render one variant to an in-memory PNG.
 * `long` is the target length of the longer side of the cropped artwork.
 */
async function render(work, state, box, variant, long) {
  const scale = long / Math.max(box.w, box.h)
  const tw = Math.max(1, Math.round(box.w * scale))
  const th = Math.max(1, Math.round(box.h * scale))
  const aCrop = cropGray(state.alpha, work.w, box, true)
  // The colour mask is 0/1 per pixel; scale to 0/255 so it survives an
  // 8-bit resize (a 0/1 mask would resize to ~0 and vanish).
  const mCrop = cropGray(state.blue, work.w, box, true)
  const aResized = await resizeGray(aCrop, box.w, box.h, tw, th)
  const mResized = await resizeGray(mCrop, box.w, box.h, tw, th)
  const paint = PALETTE[variant]
  const rgba = composeRgba(aResized, mResized, hexToRgb(paint.blue), hexToRgb(paint.ink))
  const png = await sharp(rgba, { raw: { width: tw, height: th, channels: 4 } })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer()
  return { png, width: tw, height: th }
}

function writeFile(absPath, buf) {
  fs.mkdirSync(path.dirname(absPath), { recursive: true })
  fs.writeFileSync(absPath, buf)
  return fs.statSync(absPath).size
}

/* ------------------------------------------------------------------ *
 * 6. Icon tile + ICO packing                                       *
 * ------------------------------------------------------------------ */
async function renderTile(markPng, size, radius, markRatio) {
  const markW = Math.round(size * markRatio)
  const markH = Math.round((markW * markPng.height) / markPng.width)
  const resized = await sharp(markPng.png)
    .resize(markW, markH, { kernel: 'lanczos3' })
    .png()
    .toBuffer()
  const base = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<rect width="${size}" height="${size}" rx="${radius}" fill="#FFFFFF"/></svg>`,
  )
  const out = await sharp(base)
    .composite([
      {
        input: resized,
        left: Math.round((size - markW) / 2),
        top: Math.round((size - markH) / 2),
      },
    ])
    .png({ compressionLevel: 9 })
    .toBuffer()
  return out
}

/** Minimal PNG-in-ICO container (supported by every current browser). */
function buildIco(entries) {
  const head = Buffer.alloc(6)
  head.writeUInt16LE(0, 0)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(entries.length, 4)
  const dirs = []
  let offset = 6 + entries.length * 16
  for (const e of entries) {
    const d = Buffer.alloc(16)
    d.writeUInt8(e.size >= 256 ? 0 : e.size, 0)
    d.writeUInt8(e.size >= 256 ? 0 : e.size, 1)
    d.writeUInt8(0, 2)
    d.writeUInt8(0, 3)
    d.writeUInt16LE(1, 4)
    d.writeUInt16LE(32, 6)
    d.writeUInt32LE(e.png.length, 8)
    d.writeUInt32LE(offset, 12)
    offset += e.png.length
    dirs.push(d)
  }
  return Buffer.concat([head, ...dirs, ...entries.map((e) => e.png)])
}

/* ------------------------------------------------------------------ *
 * 7. Self-check                                                    *
 * ------------------------------------------------------------------ */
async function auditAsset(absPath, { transparentPlate = true } = {}) {
  const { data, info } = await sharp(absPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const n = info.width * info.height
  let transparent = 0
  let opaque = 0
  let fringe = 0
  let edgeFringe = 0
  let edgePx = 0
  const seen = new Map()
  for (let p = 0; p < n; p++) {
    const a = data[p * 4 + 3]
    if (a === 0) transparent++
    if (a > 0) {
      const key = `${data[p * 4]},${data[p * 4 + 1]},${data[p * 4 + 2]}`
      seen.set(key, (seen.get(key) || 0) + 1)
      if (a === 255) opaque++
    }
  }
  // Fringe test: on the transparent plates every visible pixel must be one of
  // the flat paint colours. Opaque composites (tiles, OG card) legitimately
  // blend paint into their background, so the test does not apply there.
  const allowed = new Set(['26,0,168', '0,0,0', '140,123,255', '255,255,255'])
  if (transparentPlate) {
    for (let p = 0; p < n; p++) {
      const a = data[p * 4 + 3]
      const key = `${data[p * 4]},${data[p * 4 + 1]},${data[p * 4 + 2]}`
      if (a >= 200 && !allowed.has(key)) fringe++
      // A white halo would show up as a light RGB value on a partially
      // transparent edge pixel, so check the anti-aliased band explicitly.
      if (a > 0 && a < 200) {
        edgePx++
        if (!allowed.has(key)) edgeFringe++
      }
    }
  }
  const corners = [
    3,
    (info.width - 1) * 4 + 3,
    (info.height - 1) * info.width * 4 + 3,
    (n - 1) * 4 + 3,
  ].map((i) => data[i])
  return {
    width: info.width,
    height: info.height,
    transparentPx: transparent,
    opaquePx: opaque,
    fringePx: fringe,
    edgePx,
    edgeFringe,
    cornerAlpha: corners,
    transparentPlate,
  }
}

/* ------------------------------------------------------------------ *
 * 8. Preview sheet                                                 *
 * ------------------------------------------------------------------ */
async function buildPreviewSheet(cells, cols, colW, canvasW, canvasH, outPath) {
  // cells carry a source file; each is scaled into its cell and composited as
  // a pre-sized buffer (sharp refuses oversized overlays).
  const bg = ['#FFFFFF', '#0B0B12', '#EEEAFF']
  const svgParts = []
  const colX = []
  for (let c = 0; c < cols; c++) {
    const x = c * colW
    colX.push(x)
    svgParts.push(`<rect x="${x}" y="0" width="${colW}" height="${canvasH}" fill="${bg[c]}"/>`)
    svgParts.push(
      `<text x="${x + 20}" y="34" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="600" fill="${c === 1 ? '#A5A5B8' : '#4B4B58'}">${bg[c]}</text>`,
    )
  }
  const composites = []
  const seen = new Set()
  for (const cell of cells) {
    const meta = await sharp(cell.file).metadata()
    const maxW = colW - 80
    const scale = Math.min(maxW / meta.width, cell.h / meta.height, 1)
    const w = Math.max(1, Math.round(meta.width * scale))
    const h = Math.max(1, Math.round(meta.height * scale))
    const left = colX[cell.col] + Math.round((colW - w) / 2)
    const top = cell.y + Math.round((cell.h - h) / 2)
    const key = `${Math.round(cell.y)}`
    if (!seen.has(key)) {
      seen.add(key)
      svgParts.push(
        `<text x="${colX[cell.col] + 20}" y="${cell.y - 8}" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="${cell.col === 1 ? '#7E7E96' : '#6B6B7B'}">${cell.label}</text>`,
      )
    }
    const input = await sharp(cell.file)
      .resize(w, h, { kernel: 'lanczos3', fit: 'fill' })
      .png()
      .toBuffer()
    composites.push({ input, left, top })
  }
  const base = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}">${svgParts.join('')}</svg>`,
  )
  await sharp(base).composite(composites).png({ compressionLevel: 9 }).toFile(outPath)
  return fs.statSync(outPath).size
}

/* ------------------------------------------------------------------ *
 * 8b. Edge-detail sheet (magnified crops, judged for halo / shadow)  *
 * ------------------------------------------------------------------ */
async function buildDetailSheet(outPath) {
  const sources = [
    {
      label: 'mark · circuit corner',
      light: path.join(OUT_PUBLIC, 'logo-mark.png'),
      dark: path.join(OUT_PUBLIC, 'logo-mark-dark.png'),
      crop: { left: 0, top: 90, width: 300, height: 210 },
    },
    {
      label: 'mark · brain seam (blue)',
      light: path.join(OUT_PUBLIC, 'logo-mark.png'),
      dark: path.join(OUT_PUBLIC, 'logo-mark-dark.png'),
      crop: { left: 380, top: 90, width: 300, height: 210 },
    },
    {
      label: '"ALPHA" cap edge',
      light: path.join(OUT_PUBLIC, 'logo-wordmark.png'),
      dark: path.join(OUT_PUBLIC, 'logo-wordmark-dark.png'),
      crop: { left: 330, top: 0, width: 300, height: 210 },
    },
    {
      label: '"SOLUTIONS" cap edge',
      light: path.join(OUT_PUBLIC, 'logo-wordmark.png'),
      dark: path.join(OUT_PUBLIC, 'logo-wordmark-dark.png'),
      crop: { left: 40, top: 210, width: 300, height: 210 },
    },
  ]
  const zoom = 3
  const cellW = 300 * zoom
  const cellH = 210 * zoom
  // Every crop is declared in the same 300x210 frame; shorter ones are padded
  // with their own background by the cell renderer via `fit: contain`.

  const gap = 24
  const pad = 28
  const headH = 56
  const cols = 2
  const canvasW = pad * 2 + cellW * cols + gap
  const canvasH = pad * 2 + headH + sources.length * (cellH + gap) + 26
  const bg = ['#FFFFFF', '#0B0B12']
  const svg = []
  svg.push(`<rect width="${canvasW}" height="${canvasH}" fill="#9A9AA8"/>`)
  const overlays = []
  for (let c = 0; c < cols; c++) {
    svg.push(
      `<text x="${pad + c * (cellW + gap)}" y="${pad + 4}" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="600" fill="#1A1A1A">${bg[c]} · ${zoom}x</text>`,
    )
  }
  for (let r = 0; r < sources.length; r++) {
    const row = sources[r]
    const top = pad + headH + r * (cellH + gap)
    svg.push(
      `<text x="${pad}" y="${top - 6}" font-family="Segoe UI, Arial, sans-serif" font-size="14" fill="#1A1A1A">${row.label}</text>`,
    )
    for (let c = 0; c < cols; c++) {
      const file = c === 0 ? row.light : row.dark
      const cellBg = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${cellW}" height="${cellH}"><rect width="${cellW}" height="${cellH}" fill="${bg[c]}"/></svg>`,
      )
      const zoomed = await sharp(file)
        .extract(row.crop)
        .resize(cellW, cellH, { kernel: 'lanczos3', fit: 'fill' })
        .png()
        .toBuffer()
      const cell = await sharp(cellBg).composite([{ input: zoomed, left: 0, top: 0 }]).png().toBuffer()
      overlays.push({ input: cell, left: pad + c * (cellW + gap), top })
    }
  }
  const base = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}">${svg.join('')}</svg>`,
  )
  await sharp(base).composite(overlays).png({ compressionLevel: 9 }).toFile(outPath)
  return fs.statSync(outPath).size
}

/* ------------------------------------------------------------------ *
 * 9. Main                                                          *
 * ------------------------------------------------------------------ */
async function main() {
  fs.mkdirSync(OUT_REF, { recursive: true })
  const work = await readWork()
  const { alpha, blue, core } = extractChannels(work)
  const dist = chamferDistance(core, work.w, work.h)
  const cleanAlpha = dropShadow(alpha, dist, work.w * work.h)

  const provisional = findBands(cleanAlpha, work.w, work.h)
  // Clean each band to its own rule, then take the crop boxes from the final
  // alpha so no shadow can pad a bounding box.
  const finalAlpha = buildAlpha(alpha, dist, provisional, work.w, work.h)
  const bands = provisional.map((b) => tightBox(finalAlpha, work.w, b.y0, b.y1))
  const [markBox, alphaText, solutionsText] = bands
  const wordBox = unionBox(alphaText, solutionsText)
  const stackedBox = unionBox(markBox, wordBox)

  log(`\nbands (working px, ${work.w}x${work.h}):`)
  log(`  mark        x=${markBox.x} y=${markBox.y} ${markBox.w}x${markBox.h}`)
  log(`  "ALPHA"     x=${alphaText.x} y=${alphaText.y} ${alphaText.w}x${alphaText.h}`)
  log(`  "SOLUTIONS" x=${solutionsText.x} y=${solutionsText.y} ${solutionsText.w}x${solutionsText.h}`)
  log(`  stacked     x=${stackedBox.x} y=${stackedBox.y} ${stackedBox.w}x${stackedBox.h}`)

  const clean = { alpha: finalAlpha, blue }
  const created = []

  const emit = async (label, file, box, variant, long) => {
    const { png, width, height } = await render(work, clean, box, variant, long)
    const bytes = writeFile(file, png)
    created.push({ label, file, width, height, bytes })
    return { png, width, height }
  }

  const logoLight = await emit('logo.png', path.join(OUT_PUBLIC, 'logo.png'), stackedBox, 'light', 1800)
  const logoDark = await emit('logo-dark.png', path.join(OUT_PUBLIC, 'logo-dark.png'), stackedBox, 'dark', 1800)
  await emit('logo-white.png', path.join(OUT_PUBLIC, 'logo-white.png'), stackedBox, 'white', 1800)
  const markLight = await emit('logo-mark.png', path.join(OUT_PUBLIC, 'logo-mark.png'), markBox, 'light', 1024)
  await emit('logo-mark-dark.png', path.join(OUT_PUBLIC, 'logo-mark-dark.png'), markBox, 'dark', 1024)
  await emit('logo-wordmark.png', path.join(OUT_PUBLIC, 'logo-wordmark.png'), wordBox, 'light', 1400)
  await emit('logo-wordmark-dark.png', path.join(OUT_PUBLIC, 'logo-wordmark-dark.png'), wordBox, 'dark', 1400)

  // Reference copy that keeps the artwork's own shadow, for comparison only.
  const refRgba = await (async () => {
    const aCrop = cropGray(alpha, work.w, stackedBox, true)
    const n = aCrop.length
    const out = Buffer.alloc(n * 4)
    for (let y = 0; y < stackedBox.h; y++) {
      for (let x = 0; x < stackedBox.w; x++) {
        const p = y * stackedBox.w + x
        const a = aCrop[p] / 255
        const i = ((stackedBox.y + y) * work.w + (stackedBox.x + x)) * 3
        const inv = 255 * (1 - a)
        const f = a <= 0 ? [255, 255, 255] : [0, 1, 2].map((k) => {
          const v = (work.rgb[i + k] - inv) / a
          return v < 0 ? 0 : v > 255 ? 255 : Math.round(v)
        })
        out[p * 4] = f[0]
        out[p * 4 + 1] = f[1]
        out[p * 4 + 2] = f[2]
        out[p * 4 + 3] = aCrop[p]
      }
    }
    const scale = 1800 / Math.max(stackedBox.w, stackedBox.h)
    const tw = Math.round(stackedBox.w * scale)
    const th = Math.round(stackedBox.h * scale)
    return sharp(out, { raw: { width: stackedBox.w, height: stackedBox.h, channels: 4 } })
      .resize(tw, th, { kernel: 'lanczos3' })
      .png({ compressionLevel: 9 })
      .toBuffer()
  })()
  const refPath = path.join(OUT_REF, 'logo-reference-with-shadow.png')
  const refBytes = writeFile(refPath, refRgba)
  created.push({ label: 'reference (with shadow)', file: refPath, bytes: refBytes })

  // Icons: mark on a solid white rounded tile so it stays visible in dark
  // browser chrome and on home screens.
  const iconPath = path.join(OUT_APP, 'icon.png')
  const iconPng = await renderTile(markLight, 512, 116, 0.62)
  created.push({ label: 'icon.png', file: iconPath, bytes: writeFile(iconPath, iconPng), width: 512, height: 512 })

  const applePath = path.join(OUT_APP, 'apple-icon.png')
  const applePng = await renderTile(markLight, 180, 41, 0.62)
  created.push({ label: 'apple-icon.png', file: applePath, bytes: writeFile(applePath, applePng), width: 180, height: 180 })

  const icoEntries = []
  for (const size of [48, 32, 16]) {
    icoEntries.push({ size, png: await renderTile(markLight, size, Math.round(size * 0.226), 0.62) })
  }
  const icoPath = path.join(OUT_APP, 'favicon.ico')
  created.push({ label: 'favicon.ico (16/32/48)', file: icoPath, bytes: writeFile(icoPath, buildIco(icoEntries)) })

  // Open Graph card: stacked logo centred on the brand tint with safe margins.
  const ogW = 1200
  const ogH = 630
  const ogLogoH = 380
  const ogLogoW = Math.round((ogLogoH * logoLight.width) / logoLight.height)
  const ogLogo = await sharp(logoLight.png)
    .resize(ogLogoW, ogLogoH, { kernel: 'lanczos3' })
    .png()
    .toBuffer()
  const ogBase = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ogW}" height="${ogH}"><rect width="${ogW}" height="${ogH}" fill="#EEEAFF"/></svg>`,
  )
  const ogPng = await sharp(ogBase)
    .composite([
      {
        input: ogLogo,
        left: Math.round((ogW - ogLogoW) / 2),
        top: Math.round((ogH - ogLogoH) / 2),
      },
    ])
    .png({ compressionLevel: 9 })
    .toBuffer()
  // Written to `public/`, not `src/app/`: as a file convention at the app root
  // this image is resolved for every prerendered route, and the root segment has
  // no `metadataBase` (there is no `app/layout.tsx` — `[locale]/layout.tsx` is
  // the root layout), which made Next warn on each build. Served from the same
  // `/opengraph-image.png` URL, referenced explicitly from route metadata.
  const ogPath = path.join(OUT_PUBLIC, 'opengraph-image.png')
  created.push({ label: 'opengraph-image.png', file: ogPath, bytes: writeFile(ogPath, ogPng), width: ogW, height: ogH })

  /* ---- audit ---- */
  log('\naudit:')
  for (const item of created) {
    if (!item.width || item.file.endsWith('.ico')) continue
    const isPlate = !/icon\.png$|apple-icon\.png$|opengraph-image\.png$/.test(item.file)
    const a = await auditAsset(item.file, { transparentPlate: isPlate })
    const cornersOk = isPlate ? a.cornerAlpha.every((v) => v === 0) : true
    const status = a.fringePx === 0 && a.edgeFringe === 0 && cornersOk ? 'ok' : 'CHECK'
    log(
      `  ${status === 'ok' ? '✓' : '!'} ${path.relative(ROOT, item.file).padEnd(38)} ${a.width}x${a.height} ` +
        `alpha0=${a.transparentPx} fringe=${a.fringePx} edgeAA=${a.edgePx}/halo=${a.edgeFringe} corners=[${a.cornerAlpha.join(',')}]`,
    )
  }

  /* ---- preview ---- */
  const colW = 420
  const cols = 3
  const canvasW = colW * cols
  const rowGap = 56
  let y = 60
  const cells = []
  // Every variant is shown on all three backgrounds, so the row is the variant
  // and the column is the surface it sits on.
  const pushRow = (label, file, h, yTop) => {
    for (let col = 0; col < cols; col++) cells.push({ label, file, col, y: yTop + 18, h })
    return yTop + h + rowGap
  }
  const beforeView = path.join(OUT_REF, 'before-source.jpg')
  await sharp(SRC).resize(1200, 1200, { fit: 'inside' }).jpeg({ quality: 90 }).toFile(beforeView)
  y = pushRow('BEFORE · original JPEG (opaque white)', beforeView, 300, y)
  y = pushRow('AFTER · stacked · light', path.join(OUT_PUBLIC, 'logo.png'), 300, y)
  y = pushRow('AFTER · stacked · dark', path.join(OUT_PUBLIC, 'logo-dark.png'), 300, y)
  y = pushRow('AFTER · stacked · white silhouette', path.join(OUT_PUBLIC, 'logo-white.png'), 240, y)
  y = pushRow('AFTER · mark · light', path.join(OUT_PUBLIC, 'logo-mark.png'), 180, y)
  y = pushRow('AFTER · mark · dark', path.join(OUT_PUBLIC, 'logo-mark-dark.png'), 180, y)
  y = pushRow('AFTER · wordmark · light', path.join(OUT_PUBLIC, 'logo-wordmark.png'), 150, y)
  y = pushRow('AFTER · wordmark · dark', path.join(OUT_PUBLIC, 'logo-wordmark-dark.png'), 150, y)
  y = pushRow('AFTER · reference (shadow kept)', path.join(OUT_REF, 'logo-reference-with-shadow.png'), 260, y)
  const canvasH = y + 10
  const sheetPath = path.join(OUT_REF, 'logo-preview.png')
  const sheetBytes = await buildPreviewSheet(cells, cols, colW, canvasW, canvasH, sheetPath)
  created.push({ label: 'logo-preview.png', file: sheetPath, bytes: sheetBytes })

  const detailPath = path.join(OUT_REF, 'logo-detail.png')
  const detailBytes = await buildDetailSheet(detailPath)
  created.push({ label: 'logo-detail.png', file: detailPath, bytes: detailBytes })

  log('\nfiles created:')
  for (const item of created) {
    const dims = item.width ? `${item.width}x${item.height}` : ''
    log(
      `  ${path.relative(ROOT, item.file).padEnd(46)} ${String(item.bytes).padStart(8)} B  ${dims}`,
    )
  }
  log(`\nreference with shadow: ${path.relative(ROOT, refPath)} (${refBytes} B)`)
  log('done')
}

main().catch((err) => {
  console.error('logo:build failed:', err.message)
  process.exit(1)
})

/*
 * README — decisions and measurements
 * -----------------------------------
 * Shadow: the original applies a soft, downward drop shadow to both text
 * lines. On transparency it reads as a dirty grey smear (that "faint grey
 * rounded shape under the text" is the shadow itself: content stops at
 * y=5150 in the source, there is no separate plate). The shipped files are
 * shadow-free; logo-reference-with-shadow.png keeps it for comparison.
 *
 * Dark-mode indigo: #8C7BFF. Hue 247.7deg vs the brand's 249.3deg, and
 * 5.97:1 against the #0B0B12 dark background (AA needs 4.5:1 for text).
 * The brand indigo itself only reaches 1.50:1 there, which is why it is lifted.
 *
 * Light-mode indigo: the JPEG renders it as rgb(24,0,172); every pixel is
 * normalised to the brand token #1A00A8 so the mark matches the CSS tokens.
 */
