import {
  DEFAULT_COLUMN_WIDTH,
  DEFAULT_ROW_HEIGHT,
  cellName,
  columnName,
  parseCell,
  parseLines,
  parseRange,
  type CellRange,
  type CellStyle,
  type CellValue,
  type Workbook,
  type WorkbookSheet,
} from '@shared/artifact-sheet'
import type { Formulas } from './formula'

export function readBook(text: string): Workbook | null {
  try {
    const book = JSON.parse(text) as Workbook
    return Array.isArray(book?.sheets) ? book : null
  } catch {
    return null
  }
}

const two = (n: number) => String(n).padStart(2, '0')
/** A day as Excel counts it, from the last one of 1899, in the order its format has. */
function dateText(serial: number, format: string): string {
  const d = new Date(Math.round((serial - 25_569) * 86_400_000))
  const parts: Record<string, string> = {
    yyyy: String(d.getUTCFullYear()),
    yy: two(d.getUTCFullYear() % 100),
    mm: two(d.getUTCMonth() + 1),
    m: String(d.getUTCMonth() + 1),
    dd: two(d.getUTCDate()),
    d: String(d.getUTCDate()),
    hh: two(d.getUTCHours()),
    h: String(d.getUTCHours()),
    ss: two(d.getUTCSeconds()),
    s: String(d.getUTCSeconds()),
  }
  let hour = false
  return format.replace(/yyyy|yy|mm|m|dd|d|hh|h|ss|s/g, (part) => {
    // An `m` after the hour stands for minutes.
    const minutes = hour && part[0] === 'm'
    hour = part[0] === 'h'
    return minutes
      ? part.length > 1
        ? two(d.getUTCMinutes())
        : String(d.getUTCMinutes())
      : parts[part]!
  })
}
/** A number as its format writes it, for the formats that are common; others show it as it is. */
export function numberText(value: number, format?: string): string {
  if (!format || /^general$/i.test(format))
    return String(Number.isInteger(value) ? value : Number(value.toPrecision(12)))
  const sections = format.split(';')
  const own = value < 0 && sections[1] !== undefined
  const section = (own ? sections[1]! : sections[0]!).replace(/\[[^\]]*\]/g, '')
  const plain = section.replace(/"[^"]*"|\\./g, '')
  if (/[ymdhs]/i.test(plain) && !/[0#]/.test(plain))
    return dateText(value, section.replace(/["\\]/g, '').toLowerCase())
  const digits = /[#0?][#0?,]*(?:\.([#0?]*))?/.exec(plain)
  if (!digits) return section.replace(/["\\]/g, '').replace('@', String(value)) || String(value)
  const places = digits[1] ?? ''
  const scaled = Math.abs(value) * (plain.includes('%') ? 100 : 1)
  let [whole, rest = ''] = scaled.toFixed(Math.min(places.length, 10)).split('.') as [
    string,
    string?,
  ]
  const least = places.replace(/#+$/, '').length
  while (rest.length > least && rest.endsWith('0')) rest = rest.slice(0, -1)
  if (digits[0].includes(',')) whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const text = rest ? `${whole}.${rest}` : whole
  const around = section.replace(/_.|\*./g, '')
  const shown = around
    .replace(/"([^"]*)"|\\(.)/g, (_, quoted, one) => quoted ?? one)
    .replace(/[#0?][#0?,]*(?:\.[#0?]*)?/, text)
  return (value < 0 && !own ? '-' : '') + shown
}

export interface GridCell {
  text: string
  formula?: string
  style: CellStyle
  number: boolean
  /** How many columns and rows it covers. */
  wide: number
  tall: number
}
export interface Grid {
  columns: number[]
  rows: number[]
  /** Where each column begins. */
  lefts: number[]
  width: number
  freeze: { rows: number; columns: number }
  cell: (row: number, column: number) => GridCell | null
}
const within = (r: CellRange, row: number, column: number) =>
  row >= r.r1 && row <= r.r2 && column >= r.c1 && column <= r.c2
const shown = (value: CellValue | null | undefined, format?: string) =>
  typeof value === 'number'
    ? numberText(value, format)
    : typeof value === 'boolean'
      ? value
        ? 'TRUE'
        : 'FALSE'
      : (value ?? '')

/** A sheet as it is drawn: how wide and tall its lines are, and what stands in each cell. */
export function gridOf(book: Workbook, sheet: WorkbookSheet, formulas: Formulas): Grid {
  const own = book.sheets.indexOf(sheet)
  const cells = new Map<string, WorkbookSheet['cells'][string]>()
  let lastRow = 0
  let lastColumn = 0
  for (const [address, input] of Object.entries(sheet.cells ?? {})) {
    const at = parseCell(address)
    if (!at || input === null) continue
    cells.set(`${at.row} ${at.col}`, input)
    lastRow = Math.max(lastRow, at.row)
    lastColumn = Math.max(lastColumn, at.col)
  }
  const ranges = (texts: string[] = []) => texts.flatMap((text) => parseRange(text) ?? [])
  const merges = ranges(sheet.merges)
  for (const m of merges) {
    lastRow = Math.max(lastRow, m.r2)
    lastColumn = Math.max(lastColumn, m.c2)
  }
  const styleOf = (style?: string | CellStyle): CellStyle =>
    (typeof style === 'string' ? book.styles?.[style] : style) ?? {}
  const formats = (sheet.formats ?? []).flatMap(({ range, style }) => {
    const at = parseRange(range)
    return at ? [{ at, style: styleOf(style) }] : []
  })
  const hidden = (kind: 'rows' | 'columns', lines: string[] = []) => {
    const spans = lines.flatMap((text) => parseLines(kind, text) ?? [])
    return (n: number) => spans.some((s) => n >= s.from && n <= s.to)
  }
  const noColumn = hidden('columns', sheet.hiddenColumns)
  const noRow = hidden('rows', sheet.hiddenRows)
  // A little past what is filled, so an almost empty sheet still looks like one.
  const columns = Array.from({ length: Math.max(lastColumn + 2, 6) }, (_, i) =>
    noColumn(i) ? 0 : Math.max(24, sheet.columns?.[columnName(i)] ?? DEFAULT_COLUMN_WIDTH),
  )
  const rows = Array.from({ length: Math.max(lastRow + 3, 20) }, (_, i) =>
    noRow(i) ? 0 : Math.max(20, sheet.rows?.[String(i + 1)] ?? DEFAULT_ROW_HEIGHT),
  )
  const lefts = columns.reduce<number[]>((at, w) => [...at, at.at(-1)! + w], [0])
  return {
    columns,
    rows,
    lefts,
    width: lefts.at(-1)!,
    freeze: {
      rows: Math.min(sheet.freeze?.rows ?? 0, 6),
      columns: Math.min(sheet.freeze?.columns ?? 0, 2),
    },
    cell(row, column) {
      const merged = merges.find((m) => within(m, row, column))
      if (merged && (merged.r1 !== row || merged.c1 !== column)) return null
      const input = cells.get(`${row} ${column}`)
      const whole = typeof input === 'object' && input !== null ? input : undefined
      let style: CellStyle | undefined
      for (const f of formats) if (within(f.at, row, column)) style = { ...style, ...f.style }
      if (whole?.s) style = { ...style, ...styleOf(whole.s) }
      if (input === undefined && !style && !merged) return null
      const held = whole ? whole.v : (input as CellValue | undefined)
      const typed = whole?.f ?? (typeof held === 'string' && /^=./.test(held) ? held : undefined)
      const formula = typed === undefined ? undefined : typed.startsWith('=') ? typed : `=${typed}`
      const value =
        formula === undefined ? held : formulas.result(own, cellName({ row, col: column }))
      return {
        // One that is not known here shows what it would work out.
        text: whole?.text ?? (value === undefined ? (formula ?? '') : shown(value, style?.format)),
        formula,
        style: style ?? {},
        number: typeof value === 'number',
        wide: merged ? merged.c2 - merged.c1 + 1 : 1,
        tall: merged ? merged.r2 - merged.r1 + 1 : 1,
      }
    },
  }
}
