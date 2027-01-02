import {
  cellName,
  columnIndex,
  parseCell,
  parseRange,
  type CellValue,
  type Workbook,
} from '@shared/artifact-sheet'
import { numberText } from './sheet'

/** An agent writes formulas without their results. This works out the common ones; what it does not
 *  know stays undefined, and the cell shows the formula itself. */
export type Result = number | string | boolean | null
class Wrong {
  constructor(readonly name: string) {}
}
interface Area {
  sheet: number
  r1: number
  c1: number
  r2: number
  c2: number
}
type Value = Result | Wrong
type Part = () => Value | Area
class NotKnown extends Error {}

const isArea = (v: Value | Area): v is Area => typeof v === 'object' && v !== null && 'r1' in v
// Letters beyond the English ones are any, for not each engine can name them.
const TOKEN =
  /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|"((?:[^"]|"")*)"|(#[A-Z/0]+[!?]?)|((?:'(?:[^']|'')+'|[A-Za-z_\u0080-\uffff][\w.\u0080-\uffff]*)!)?(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3})(?![\w(.\u0080-\uffff])|([A-Za-z][A-Za-z0-9.]*)|(<>|<=|>=|[-+*/^&=<>(),;%]))/y
interface Token {
  number?: number
  text?: string
  wrong?: string
  sheet?: string
  ref?: string
  word?: string
  sign?: string
}
function tokensOf(formula: string): Token[] {
  const tokens: Token[] = []
  TOKEN.lastIndex = 1
  while (TOKEN.lastIndex < formula.length) {
    if (!formula.slice(TOKEN.lastIndex).trim()) break
    const m = TOKEN.exec(formula)
    if (!m) throw new NotKnown(formula)
    const [, number, text, wrong, sheet, ref, word, sign] = m
    tokens.push({
      number: number === undefined ? undefined : Number(number),
      text: text?.replace(/""/g, '"'),
      wrong,
      sheet: sheet?.slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'"),
      ref: ref?.replace(/\$/g, '').toUpperCase(),
      word: word?.toUpperCase(),
      sign,
    })
  }
  return tokens
}

const numeric = (v: Value): number | Wrong => {
  if (v instanceof Wrong || typeof v === 'number') return v
  if (v === null) return 0
  if (typeof v === 'boolean') return Number(v)
  const n = Number(v.trim())
  return v.trim() === '' || Number.isNaN(n) ? new Wrong('#VALUE!') : n
}
const wordsOf = (v: Result) =>
  v === null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v)
const rank = (v: Result) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2)
/** Below zero where the first is the smaller one, as Excel orders what is not alike. */
function compare(a: Result, b: Result): number {
  a ??= typeof b === 'string' ? '' : 0
  b ??= typeof a === 'string' ? '' : 0
  if (rank(a) !== rank(b)) return rank(a) - rank(b)
  if (typeof a === 'string') {
    const [x, y] = [a.toLowerCase(), (b as string).toLowerCase()]
    return x < y ? -1 : x > y ? 1 : 0
  }
  return Number(a) - Number(b)
}
/** A condition of COUNTIF and its like: a value, or a sign before one, `*` and `?` in its text. */
function meets(condition: Result): (v: Result) => boolean {
  const [, sign = '=', rest = ''] = /^(<>|<=|>=|<|>|=)?([\s\S]*)$/.exec(wordsOf(condition)) ?? []
  const than: Result = rest !== '' && !Number.isNaN(Number(rest)) ? Number(rest) : rest
  if (sign === '=' || sign === '<>') {
    const like =
      typeof than === 'string'
        ? new RegExp(
            `^${than
              .replace(/[.+^${}()|[\]\\]/g, '\\$&')
              .replace(/\*/g, '[\\s\\S]*')
              .replace(/\?/g, '[\\s\\S]')}$`,
            'i',
          )
        : null
    return (v) =>
      (like ? like.test(wordsOf(v)) : v !== null && v !== '' && Number(v) === than) ===
      (sign === '=')
  }
  return (v) => {
    if (v === null || rank(v) !== rank(than)) return false
    const d = compare(v, than)
    return sign === '<' ? d < 0 : sign === '>' ? d > 0 : sign === '<=' ? d <= 0 : d >= 0
  }
}
const rounded = (n: number, places: number, how: (n: number) => number) => {
  const by = 10 ** places
  // Without the nudge 1.005 rounds down, for that is how it is kept.
  return (Math.sign(n) * how(Number((Math.abs(n) * by).toPrecision(15)))) / by
}
const DAY = 86_400_000
const dateOf = (serial: number) => new Date(Math.round((serial - 25_569) * DAY))
const serialOf = (y: number, m: number, d: number) => Date.UTC(y, m, d) / DAY + 25_569

/** How many cells all formulas of a book may look at, so that one cannot hold the app up. */
const MOST_READS = 2_000_000
const DEEPEST = 120

export class Formulas {
  private readonly done = new Map<string, Value | undefined>()
  private readonly busy = new Set<string>()
  private readonly ends: [number, number][]
  private reads = 0
  constructor(private readonly book: Workbook) {
    this.ends = book.sheets.map((sheet) => {
      const all = Object.keys(sheet.cells ?? {}).flatMap((address) => parseCell(address) ?? [])
      return all.reduce<[number, number]>(
        ([r, c], at) => [Math.max(r, at.row), Math.max(c, at.col)],
        [0, 0],
      )
    })
  }

  /** What a formula's cell comes to, an error by its name; undefined where that is not known. */
  result(sheet: number, address: string): Result | undefined {
    // The cells before it first: a long chain down a column is then never deep.
    if (!this.done.has(`${sheet} ${address}`) && !this.done.has(`${sheet} *`)) {
      this.done.set(`${sheet} *`, null)
      for (const at of Object.keys(this.book.sheets[sheet]?.cells ?? {})) this.cell(sheet, at)
    }
    const value = this.cell(sheet, address)
    return value instanceof Wrong ? value.name : value
  }

  private cell(sheet: number, address: string): Value | undefined {
    const input = this.book.sheets[sheet]?.cells?.[address]
    if (input === undefined || input === null) return null
    const whole = typeof input === 'object' ? input : undefined
    const value: CellValue | undefined = whole ? whole.v : (input as CellValue)
    const formula = whole?.f ?? (typeof value === 'string' && /^=./.test(value) ? value : undefined)
    if (formula === undefined) return value ?? null
    if (whole?.v !== undefined && whole.f !== undefined)
      return whole.error ? new Wrong(String(whole.v)) : (whole.v ?? null)
    const key = `${sheet} ${address}`
    if (this.done.has(key)) return this.done.get(key)
    if (this.busy.has(key)) return new Wrong('#REF!')
    if (this.busy.size >= DEEPEST) return undefined
    this.busy.add(key)
    let found: Value | undefined
    try {
      found = this.work(formula.startsWith('=') ? formula : `=${formula}`, sheet)
    } catch (error) {
      if (!(error instanceof NotKnown)) throw error
    } finally {
      this.busy.delete(key)
    }
    // One that only was too deep may be found from a cell nearer to it.
    if (found !== undefined || this.busy.size === 0) this.done.set(key, found)
    return found
  }

  private at(sheet: number, row: number, col: number): Value {
    if (++this.reads > MOST_READS) throw new NotKnown('too much')
    const value = this.cell(sheet, cellName({ row, col }))
    if (value === undefined) throw new NotKnown('a cell it needs')
    return value
  }
  /** An area's values, no further than the sheet is filled. */
  private all({ sheet, r1, c1, r2, c2 }: Area): Value[][] {
    const [lastRow, lastCol] = this.ends[sheet]!
    const rows: Value[][] = []
    for (let r = r1; r <= Math.min(r2, lastRow); r++) {
      const row: Value[] = []
      for (let c = c1; c <= Math.min(c2, lastCol); c++) row.push(this.at(sheet, r, c))
      rows.push(row)
    }
    return rows
  }

  private work(formula: string, own: number): Value {
    const tokens = tokensOf(formula)
    let next = 0
    const sign = (...any: string[]) => {
      const now = tokens[next]?.sign
      if (now === undefined || !any.includes(now)) return undefined
      next++
      return now
    }
    const need = (what: string) => {
      if (!sign(what)) throw new NotKnown(formula)
    }
    const one = (v: Value | Area): Value => {
      if (!isArea(v)) return v
      if (v.r1 !== v.r2 || v.c1 !== v.c2) throw new NotKnown('an area as one value')
      return this.at(v.sheet, v.r1, v.c1)
    }
    const math =
      (a: Part, b: Part, how: (x: number, y: number) => number | Wrong): Part =>
      () => {
        const x = numeric(one(a()))
        if (x instanceof Wrong) return x
        const y = numeric(one(b()))
        if (y instanceof Wrong) return y
        const made = how(x, y)
        return typeof made === 'number' && !Number.isFinite(made) ? new Wrong('#NUM!') : made
      }
    const chain =
      (below: () => Part, signs: string[], join: (s: string, a: Part, b: Part) => Part) =>
      (): Part => {
        let left = below()
        for (let s = sign(...signs); s; s = sign(...signs)) left = join(s, left, below())
        return left
      }
    const atom = (): Part => {
      if (sign('(')) {
        const inside = top()
        need(')')
        return inside
      }
      const token = tokens[next++]
      if (!token) throw new NotKnown(formula)
      if (token.number !== undefined) return () => token.number!
      if (token.text !== undefined) return () => token.text!
      if (token.wrong !== undefined) return () => new Wrong(token.wrong!)
      if (token.ref !== undefined) {
        const sheet =
          token.sheet === undefined
            ? own
            : this.book.sheets.findIndex((s) => s.name.toLowerCase() === token.sheet!.toLowerCase())
        if (sheet < 0) return () => new Wrong('#REF!')
        const area = { sheet, ...areaOf(token.ref) }
        return () => area
      }
      if (token.word === 'TRUE' || token.word === 'FALSE') {
        if (sign('(')) need(')')
        return () => token.word === 'TRUE'
      }
      if (token.word === undefined) throw new NotKnown(formula)
      need('(')
      const given: Part[] = []
      if (!sign(')')) {
        do given.push(tokens[next]?.sign && /[,;)]/.test(tokens[next]!.sign!) ? () => null : top())
        while (sign(',', ';'))
        need(')')
      }
      return this.call(token.word, given, one)
    }
    const percent = (): Part => {
      let part = atom()
      while (sign('%'))
        part = math(
          part,
          () => 100,
          (x, y) => x / y,
        )
      return part
    }
    const signed = (): Part => {
      const s = sign('-', '+')
      if (!s) return percent()
      const part = signed()
      return s === '-'
        ? math(
            () => 0,
            part,
            (x, y) => x - y,
          )
        : part
    }
    const power = chain(signed, ['^'], (_, a, b) => math(a, b, (x, y) => x ** y))
    const times = chain(power, ['*', '/'], (s, a, b) =>
      math(a, b, (x, y) => (s === '*' ? x * y : y === 0 ? new Wrong('#DIV/0!') : x / y)),
    )
    const plus = chain(times, ['+', '-'], (s, a, b) =>
      math(a, b, (x, y) => (s === '+' ? x + y : x - y)),
    )
    const join = chain(plus, ['&'], (_, a, b) => () => {
      const [x, y] = [one(a()), one(b())]
      return x instanceof Wrong ? x : y instanceof Wrong ? y : wordsOf(x) + wordsOf(y)
    })
    const top: () => Part = chain(join, ['=', '<>', '<', '>', '<=', '>='], (s, a, b) => () => {
      const [x, y] = [one(a()), one(b())]
      if (x instanceof Wrong) return x
      if (y instanceof Wrong) return y
      const d = compare(x, y)
      switch (s) {
        case '=':
          return d === 0
        case '<>':
          return d !== 0
        case '<':
          return d < 0
        case '>':
          return d > 0
        case '<=':
          return d <= 0
        default:
          return d >= 0
      }
    })
    const whole = top()
    if (next < tokens.length) throw new NotKnown(formula)
    return one(whole())
  }

  private call(name: string, given: Part[], one: (v: Value | Area) => Value): Part {
    /** The first error among what a function is given ends it. */
    const stop = (wrong: Wrong): never => {
      throw new Stop(wrong)
    }
    const value = (i: number, left: Result = null): Result => {
      if (i >= given.length) return left
      const v = one(given[i]!())
      return v instanceof Wrong ? stop(v) : v
    }
    const number = (i: number, left = 0): number => {
      const v = numeric(value(i, left))
      return v instanceof Wrong ? stop(v) : v
    }
    const words = (i: number) => wordsOf(value(i))
    const truth = (v: Result) =>
      typeof v === 'string' ? (v === '' ? false : stop(new Wrong('#VALUE!'))) : !!v
    const area = (i: number): Value[][] => {
      const v = given[i]?.()
      if (v === undefined) throw new NotKnown(name)
      return isArea(v) ? this.all(v) : [[v]]
    }
    /** What lies in areas, and what was given by itself, in one list. */
    const list = (from = 0): { v: Result; lay: boolean }[] =>
      given.slice(from).flatMap((part) => {
        const v = part()
        return (isArea(v) ? this.all(v).flat() : [v]).map((x) =>
          x instanceof Wrong ? stop(x) : { v: x, lay: isArea(v) },
        )
      })
    // Words and truths count only where they were given by themselves.
    const numbers = () =>
      list().flatMap(({ v, lay }) => {
        if (typeof v === 'number') return [v]
        if (lay || v === null) return []
        const n = numeric(v)
        return n instanceof Wrong ? stop(n) : [n]
      })
    const mean = (all: number[]) =>
      all.length ? all.reduce((a, b) => a + b, 0) / all.length : stop(new Wrong('#DIV/0!'))
    const spread = (all: number[], less: number) => {
      const m = mean(all)
      if (all.length <= less) stop(new Wrong('#DIV/0!'))
      return all.reduce((sum, n) => sum + (n - m) ** 2, 0) / (all.length - less)
    }
    /** The rows that meet each pair of an area and a condition. */
    const fitting = (from: number): boolean[] => {
      let fits: boolean[] | null = null
      for (let i = from; i < given.length; i += 2) {
        const ok = meets(value(i + 1))
        const here = area(i)
          .flat()
          .map((v) => !(v instanceof Wrong) && ok(v))
        fits = fits ? fits.map((f, n) => f && !!here[n]) : here
      }
      return fits ?? []
    }
    const picked = (from: Value[], fits: boolean[]) =>
      from.filter((v, i): v is number => fits[i] === true && typeof v === 'number')
    const sum = (all: number[]) => all.reduce((a, b) => a + b, 0)
    /** Where `what` stands in a list: the same, or the last that is no larger in a sorted one. */
    const find = (what: Result, all: Value[], near: boolean): number => {
      if (!near) {
        const ok =
          typeof what === 'string' ? meets(`=${what}`) : (v: Result) => compare(v, what) === 0
        return all.findIndex((v) => !(v instanceof Wrong) && v !== null && ok(v))
      }
      let at = -1
      all.forEach((v, i) => {
        if (!(v instanceof Wrong) && v !== null && rank(v) === rank(what) && compare(v, what) <= 0)
          at = i
      })
      return at
    }
    const or = (v: Value | undefined): Value => (v === undefined ? new Wrong('#REF!') : v)
    const now = () => {
      const d = new Date()
      return serialOf(d.getFullYear(), d.getMonth(), d.getDate())
    }
    const known: Record<string, () => Value> = {
      SUM: () => sum(numbers()),
      AVERAGE: () => mean(numbers()),
      MIN: () => numbers().reduce((a, b) => Math.min(a, b), Infinity),
      MAX: () => numbers().reduce((a, b) => Math.max(a, b), -Infinity),
      PRODUCT: () => numbers().reduce((a, b) => a * b, 1),
      MEDIAN: () => {
        const all = numbers().sort((a, b) => a - b)
        if (!all.length) return new Wrong('#NUM!')
        const half = all.length >> 1
        return all.length % 2 ? all[half]! : (all[half - 1]! + all[half]!) / 2
      },
      VAR: () => spread(numbers(), 1),
      STDEV: () => Math.sqrt(spread(numbers(), 1)),
      STDEVP: () => Math.sqrt(spread(numbers(), 0)),
      COUNT: () => list().filter(({ v }) => typeof v === 'number').length,
      COUNTA: () =>
        given.flatMap((p) => {
          const v = p()
          return (isArea(v) ? this.all(v).flat() : [v]).filter((x) => x !== null && x !== '')
        }).length,
      COUNTBLANK: () => {
        const v = given[0]?.()
        if (!v || !isArea(v)) throw new NotKnown(name)
        const filled = this.all(v)
          .flat()
          .filter((x) => x !== null && x !== '').length
        return (v.r2 - v.r1 + 1) * (v.c2 - v.c1 + 1) - filled
      },
      COUNTIF: () => fitting(0).filter(Boolean).length,
      SUMIF: () => {
        const ok = meets(value(1))
        const fits = area(0)
          .flat()
          .map((v) => !(v instanceof Wrong) && ok(v))
        return sum(picked((given.length > 2 ? area(2) : area(0)).flat(), fits))
      },
      AVERAGEIF: () => {
        const ok = meets(value(1))
        const fits = area(0)
          .flat()
          .map((v) => !(v instanceof Wrong) && ok(v))
        return mean(picked((given.length > 2 ? area(2) : area(0)).flat(), fits))
      },
      SUMIFS: () => sum(picked(area(0).flat(), fitting(1))),
      AVERAGEIFS: () => mean(picked(area(0).flat(), fitting(1))),
      SUMPRODUCT: () => {
        const all = given.map((_, i) => area(i).flat())
        return (all[0] ?? []).reduce<number>(
          (total, _, n) =>
            total +
            all.reduce((by, l) => by * (typeof l[n] === 'number' ? (l[n] as number) : 0), 1),
          0,
        )
      },
      IF: () => {
        const so = truth(value(0))
        return so ? value(1, true) : value(2, false)
      },
      IFS: () => {
        for (let i = 0; i < given.length; i += 2) if (truth(value(i))) return value(i + 1)
        return new Wrong('#N/A')
      },
      IFERROR: () => {
        try {
          const v = one(given[0]!())
          if (!(v instanceof Wrong)) return v
        } catch (error) {
          if (!(error instanceof Stop)) throw error
        }
        return value(1)
      },
      AND: () => list().every(({ v }) => v === null || truth(v)),
      OR: () => list().some(({ v }) => v !== null && truth(v)),
      NOT: () => !truth(value(0)),
      ABS: () => Math.abs(number(0)),
      INT: () => Math.floor(number(0)),
      SQRT: () => (number(0) < 0 ? new Wrong('#NUM!') : Math.sqrt(number(0))),
      POWER: () => number(0) ** number(1),
      MOD: () => {
        const by = number(1)
        return by === 0 ? new Wrong('#DIV/0!') : number(0) - by * Math.floor(number(0) / by)
      },
      ROUND: () => rounded(number(0), number(1), Math.round),
      ROUNDUP: () => rounded(number(0), number(1), Math.ceil),
      ROUNDDOWN: () => rounded(number(0), number(1), Math.floor),
      TODAY: now,
      DATE: () => serialOf(number(0), number(1) - 1, number(2)),
      YEAR: () => dateOf(number(0)).getUTCFullYear(),
      MONTH: () => dateOf(number(0)).getUTCMonth() + 1,
      DAY: () => dateOf(number(0)).getUTCDate(),
      LEN: () => words(0).length,
      LEFT: () => words(0).slice(0, number(1, 1)),
      RIGHT: () => words(0).slice(Math.max(0, words(0).length - number(1, 1))),
      MID: () => words(0).slice(number(1) - 1, number(1) - 1 + number(2)),
      TRIM: () => words(0).trim().replace(/ +/g, ' '),
      UPPER: () => words(0).toUpperCase(),
      LOWER: () => words(0).toLowerCase(),
      CONCAT: () =>
        list()
          .map(({ v }) => wordsOf(v))
          .join(''),
      TEXT: () => {
        const v = numeric(value(0))
        return v instanceof Wrong ? words(0) : numberText(v, words(1))
      },
      MATCH: () => {
        const at = find(value(0), area(1).flat(), number(2, 1) !== 0)
        return at < 0 ? new Wrong('#N/A') : at + 1
      },
      INDEX: () => {
        const all = area(0)
        // In one line the second number counts along it.
        if (all.length === 1 && given.length < 3) return or(all[0]![number(1) - 1])
        return or(all[number(1, 1) - 1]?.[number(2, 1) - 1])
      },
      VLOOKUP: () => {
        const all = area(1)
        const at = find(
          value(0),
          all.map((row) => row[0] ?? null),
          truth(value(3, true)),
        )
        return at < 0 ? new Wrong('#N/A') : or(all[at]![number(2) - 1])
      },
      XLOOKUP: () => {
        const at = find(value(0), area(1).flat(), false)
        if (at >= 0) return or(area(2).flat()[at])
        return given.length > 3 ? value(3) : new Wrong('#N/A')
      },
      RANK: () => {
        const of = number(0)
        const all = area(1)
          .flat()
          .filter((v) => typeof v === 'number')
        if (!all.includes(of)) return new Wrong('#N/A')
        const up = number(2) !== 0
        return all.filter((v) => (up ? v < of : v > of)).length + 1
      },
    }
    known.COUNTIFS = known.COUNTIF!
    known.CONCATENATE = known.CONCAT!
    known['STDEV.S'] = known.STDEV!
    known['STDEV.P'] = known.STDEVP!
    known['VAR.S'] = known.VAR!
    known['RANK.EQ'] = known.RANK!
    const run = known[name]
    if (!run) throw new NotKnown(name)
    return () => {
      try {
        const made = run()
        // The least of nothing is none.
        if (made === Infinity || made === -Infinity)
          return numbers().length ? new Wrong('#NUM!') : 0
        return typeof made === 'number' && Number.isNaN(made) ? new Wrong('#NUM!') : made
      } catch (error) {
        if (error instanceof Stop) return error.wrong
        throw error
      }
    }
  }
}
class Stop extends Error {
  constructor(readonly wrong: Wrong) {
    super(wrong.name)
  }
}

function areaOf(ref: string): Omit<Area, 'sheet'> {
  const at = parseRange(ref)
  if (at) return at
  const [a, b] = ref.split(':').map(columnIndex) as [number, number?]
  if (a < 0 || b === undefined || b < 0) throw new NotKnown(ref)
  return { r1: 0, r2: Infinity, c1: Math.min(a, b), c2: Math.max(a, b) }
}
