/**
 * Minimal CSV reader/writer for the dashboard export and import.
 * No dependencies: the format used here is RFC 4180 with `,` and `"` quoting.
 */

export type CsvRow = string[]

/** Parses CSV text (BOM tolerated, quoted fields, CRLF or LF, blank lines skipped). */
export function parseCsv(input: string): CsvRow[] {
  const text = input.replace(/^\uFEFF/, '')
  const rows: CsvRow[] = []
  let row: CsvRow = []
  let field = ''
  let inQuotes = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          inQuotes = false
        }
      } else {
        field += char
      }
      continue
    }
    if (char === '"') inQuotes = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char !== '\r') {
      field += char
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''))
}

/**
 * Escapes one cell. Values starting with `=`, `+`, `-`, `@` or a control
 * character are prefixed with an apostrophe so a spreadsheet treats them as
 * text rather than a formula (CSV injection).
 */
export function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value)
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** Serializes rows with a UTF-8 BOM and CRLF so Excel opens Arabic correctly. */
export function toCsv(rows: Array<Array<unknown>>): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`
}

export type CsvImportIssue = { line: number; message: string }

export type CsvImportPlan = {
  /** Rows that will update an existing product. */
  updates: { sku: string | null; slug: string | null; price?: number; stock?: number }[]
  /** Human-readable issues, one per rejected row. */
  issues: CsvImportIssue[]
  /** Number of non-empty data rows considered. */
  rows: number
}

const MAX_ROWS = 2000

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '_')
}

function parseNumber(value: string): number | null {
  const cleaned = value.trim().replace(/,/g, '')
  if (cleaned === '') return null
  const parsed = Number(cleaned)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Parses and validates a stock/price CSV. Nothing is written here: the caller
 * shows the plan, and only an explicit apply step persists it.
 *
 * Accepted headers: `sku` or `slug` (at least one) and `price` and/or `stock`.
 */
export function planProductImport(text: string): CsvImportPlan | { fatal: string } {
  const rows = parseCsv(text)
  if (rows.length < 2) return { fatal: 'empty' }

  const header = rows[0].map(normalizeHeader)
  const indexOf = (name: string) => header.indexOf(name)
  const keyIndex = indexOf('sku') >= 0 ? indexOf('sku') : indexOf('slug')
  const keyName = indexOf('sku') >= 0 ? 'sku' : 'slug'
  if (keyIndex < 0) return { fatal: 'missingKey' }

  const priceIndex = indexOf('price')
  const stockIndex = indexOf('stock')
  if (priceIndex < 0 && stockIndex < 0) return { fatal: 'missingValues' }

  const dataRows = rows.slice(1, MAX_ROWS + 1)
  const plan: CsvImportPlan = { updates: [], issues: [], rows: dataRows.length }
  const seen = new Set<string>()

  dataRows.forEach((cells, offset) => {
    const line = offset + 2
    const key = (cells[keyIndex] ?? '').trim()
    if (!key) {
      plan.issues.push({ line, message: 'missingKey' })
      return
    }
    if (seen.has(key.toLowerCase())) {
      plan.issues.push({ line, message: 'duplicateKey' })
      return
    }
    seen.add(key.toLowerCase())

    const update: CsvImportPlan['updates'][number] = {
      sku: keyName === 'sku' ? key : null,
      slug: keyName === 'slug' ? key : null,
    }

    if (priceIndex >= 0 && (cells[priceIndex] ?? '').trim() !== '') {
      const price = parseNumber(cells[priceIndex] ?? '')
      if (price === null || price < 0 || price > 10_000_000) {
        plan.issues.push({ line, message: 'invalidPrice' })
        return
      }
      update.price = Math.round(price * 100) / 100
    }

    if (stockIndex >= 0 && (cells[stockIndex] ?? '').trim() !== '') {
      const stock = parseNumber(cells[stockIndex] ?? '')
      if (stock === null || !Number.isInteger(stock) || stock < 0 || stock > 1_000_000) {
        plan.issues.push({ line, message: 'invalidStock' })
        return
      }
      update.stock = stock
    }

    if (update.price === undefined && update.stock === undefined) {
      plan.issues.push({ line, message: 'noValues' })
      return
    }

    plan.updates.push(update)
  })

  return plan
}
