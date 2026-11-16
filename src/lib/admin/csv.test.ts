import { describe, expect, it } from 'vitest'
import { csvCell, parseCsv, planProductImport, toCsv } from './csv'

describe('csv parsing', () => {
  it('parses quoted fields, escaped quotes and CRLF', () => {
    const rows = parseCsv('a,b\r\n"hello, world","say ""hi"""\r\n')
    expect(rows).toEqual([
      ['a', 'b'],
      ['hello, world', 'say "hi"'],
    ])
  })

  it('tolerates a BOM, blank lines and Arabic values', () => {
    const rows = parseCsv('\uFEFFsku,name\r\n\r\nA-1,وحدة طاقة\r\n')
    expect(rows).toEqual([
      ['sku', 'name'],
      ['A-1', 'وحدة طاقة'],
    ])
  })
})

describe('csv writing', () => {
  it('escapes separators, quotes and newlines', () => {
    expect(csvCell('plain')).toBe('plain')
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('two\nlines')).toBe('"two\nlines"')
  })

  it('neutralizes spreadsheet formulas and adds a BOM', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(csvCell('-5')).toBe("'-5")
    const csv = toCsv([['a', 'b']])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('\r\n')
  })
})

describe('product import planning', () => {
  it('accepts sku keyed price and stock', () => {
    const plan = planProductImport('sku,price,stock\nALPHA-0001,1999.5,12\n')
    expect('fatal' in plan).toBe(false)
    if ('fatal' in plan) return
    expect(plan.updates).toEqual([{ sku: 'ALPHA-0001', slug: null, price: 1999.5, stock: 12 }])
    expect(plan.issues).toEqual([])
  })

  it('accepts slug keys and stock-only files', () => {
    const plan = planProductImport('slug,stock\nups-1500va,7\n')
    if ('fatal' in plan) throw new Error(plan.fatal)
    expect(plan.updates[0]).toEqual({ sku: null, slug: 'ups-1500va', stock: 7 })
  })

  it('rejects invalid values and keeps price-only rows', () => {
    const plan = planProductImport('sku,price,stock\nA,-1,5\nB,10,2.5\nC,abc,1\nD,10,\n')
    if ('fatal' in plan) throw new Error(plan.fatal)
    expect(plan.issues.map((issue) => issue.message)).toEqual(['invalidPrice', 'invalidStock', 'invalidPrice'])
    // An empty stock cell leaves stock untouched; the price update is still valid.
    expect(plan.updates).toEqual([{ sku: 'D', slug: null, price: 10 }])
  })

  it('rejects a row that carries neither price nor stock', () => {
    const plan = planProductImport('sku,price,stock\nA,,\n')
    if ('fatal' in plan) throw new Error(plan.fatal)
    expect(plan.issues.map((issue) => issue.message)).toEqual(['noValues'])
    expect(plan.updates).toHaveLength(0)
  })

  it('flags duplicate keys and missing columns', () => {
    const duplicate = planProductImport('sku,stock\nA,1\nA,2\n')
    if ('fatal' in duplicate) throw new Error(duplicate.fatal)
    expect(duplicate.issues[0].message).toBe('duplicateKey')

    expect(planProductImport('name,price\nx,1\n')).toEqual({ fatal: 'missingKey' })
    expect(planProductImport('sku,name\nA,x\n')).toEqual({ fatal: 'missingValues' })
    expect(planProductImport('sku,stock\n')).toEqual({ fatal: 'empty' })
  })
})
