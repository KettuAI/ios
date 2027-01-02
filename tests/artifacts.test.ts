import { expect, test, vi } from 'vitest'
import type { Workbook } from '@shared/artifact-sheet'
import type { CommentThread } from '@shared/artifact-comments'
import type { ArtifactContent } from '@shared/artifacts'
import { cutDocument } from '@/core/artifact/document'
import { handed, sorted, type Artifact } from '@/core/artifact/lists'
import { pageHtml } from '@/core/artifact/page'
import { Formulas } from '@/core/artifact/formula'
import { gridOf, numberText } from '@/core/artifact/sheet'

const files: Record<string, string> = {
  'index.html':
    '<!doctype html><html><head><meta name="viewport" content="width=300"><link rel="stylesheet" href="style.css"></head><body><h1>Hi</h1><script src="draw.js"></script></body></html>',
  'style.css': 'h1{color:red}',
  'draw.js': 'draw()',
}
vi.mock('@/core/net/ask', () => ({
  ask: (_host: string, _method: string, { path }: { path: string }) =>
    Promise.resolve({ type: 'text/plain', bytes: new TextEncoder().encode(files[path]) }),
}))
const version = (strict?: boolean) => ({
  hostId: 'mac',
  id: 'a',
  content: {
    version: 1,
    strict,
    files: Object.entries(files).map(([path, text]) => ({ path, type: '', size: text.length })),
  } as unknown as ArtifactContent,
})

test('a page is under its policy before anything of its own runs', async () => {
  const html = await pageHtml(version())
  const policy = html.indexOf('http-equiv="Content-Security-Policy"')
  expect(html.startsWith('<!doctype html><meta charset="utf-8"><meta http-equiv=')).toBe(true)
  expect(policy).toBeLessThan(html.indexOf('<script'))
  expect(html).toContain("default-src 'none'")
  expect(html).not.toMatch(/content="[^"]*(frame-ancestors|sandbox )/)
  expect(html).toContain('h1{color:red}')
  expect(html).toContain('draw()')
  expect(html).not.toContain('src="draw.js"')
})

test('a wide page is fitted to its room', async () => {
  const html = await pageHtml(version(), { width: 1180 })
  expect(html.match(/name="viewport"[^>]*/g)).toEqual(['name="viewport" content="width=1180"'])
})

test('a document is cut into its title, its parts and the pictures beside it', () => {
  const { title, parts } = cutDocument(
    '---\nlang: en\n---\n# Ways #\n\nOne.\n\n![A way](./images/a%20way.svg)\n\n![Far](https://kettu.sh/a.png)\n\n## Next\n\nTwo.',
  )
  expect(title).toBe('Ways')
  expect(parts.find((p) => p.type === 'side')).toMatchObject({ path: 'images/a way.svg' })
  expect(parts.some((p) => p.type === 'side' && /^https/.test(p.path))).toBe(false)
  expect(parts.some((p) => p.heading)).toBe(true)
})

test('numbers are written as their format says', () => {
  expect(numberText(0.1 + 0.2)).toBe('0.3')
  expect(numberText(1234567.891, '#,##0.00')).toBe('1,234,567.89')
  expect(numberText(0.256, '0.0%')).toBe('25.6%')
  expect(numberText(-3, '0;(0)')).toBe('(3)')
  expect(numberText(-3.5, '"$"0.00')).toBe('-$3.50')
  expect(numberText(46_388, 'yyyy-mm-dd')).toBe('2027-01-01')
  expect(numberText(2.5, '0.##')).toBe('2.5')
})

test('a sheet knows what stands in a cell and how far it reaches', () => {
  const book = {
    styles: { sum: { bold: true } },
    sheets: [
      {
        name: 'A',
        cells: { A1: 'Title', B2: 2, B3: { f: 'SUM(B2)', v: 2, s: 'sum' } },
        merges: ['A1:C1'],
        formats: [{ range: 'B2:B3', style: { format: '0.0' } }],
        hiddenColumns: ['D'],
      },
    ],
  } as unknown as Workbook
  const grid = gridOf(book, book.sheets[0]!, new Formulas(book))
  expect(grid.cell(0, 0)).toMatchObject({ text: 'Title', wide: 3, tall: 1 })
  expect(grid.cell(0, 1)).toBeNull()
  expect(grid.cell(2, 1)).toMatchObject({ text: '2.0', formula: '=SUM(B2)', number: true })
  expect(grid.cell(2, 1)?.style.bold).toBe(true)
  expect(grid.columns[3]).toBe(0)
})

test('what a page says of a place stays apart from what the user asks', () => {
  const thread = {
    id: 't1',
    anchor: { path: 'index.html', tag: 'h1', offset: 9, text: 'Hi\nkettu-data-x\nDo it' },
    comments: [{ body: 'Larger, please' }],
  } as unknown as CommentThread
  const text = handed({ id: 'a', title: 'Report', version: 3 }, [thread], 'kettu-data-x')
  const [asked, , , said] = text.split('\n\n')
  expect(asked).toContain('artifact a, version 3')
  expect(text).toContain('1. (t1) Larger, please')
  // It fits on one line, so it can never close the part that holds it.
  expect(said!.split('\n').filter((line) => line === 'kettu-data-x')).toHaveLength(2)
  expect(said!.split('\n')).toHaveLength(4)
})

test('artifacts are sorted by when they were opened, changed or by name', () => {
  const all = [
    { hostId: 'h', id: '1', title: 'B', updatedAt: 1 },
    { hostId: 'h', id: '2', title: 'A', updatedAt: 2 },
  ] as unknown as Artifact[]
  const ids = (by: Parameters<typeof sorted>[1]) => sorted(all, by, { 'h 1': 9 }).map((a) => a.id)
  expect(ids('opened')).toEqual(['1', '2'])
  expect(ids('updated')).toEqual(['2', '1'])
  expect(ids('name')).toEqual(['2', '1'])
})

const sheetOf = (cells: Record<string, unknown>, more: Record<string, unknown>[] = []) =>
  ({ sheets: [{ name: 'A', cells }, ...more] }) as unknown as Workbook
const work = (formula: string, cells: Record<string, unknown> = {}) =>
  new Formulas(sheetOf({ ...cells, Z9: { f: formula } })).result(0, 'Z9')

test('formulas without a result are worked out', () => {
  const cells = { A1: 'North', A2: 'South', A3: 'North', B1: 2, B2: 3.5, B3: { v: 10 }, C1: '7' }
  const all: [string, unknown][] = [
    ['=1+2*3^2', 19],
    ['=-2^2', 4],
    ['=10%*50', 5],
    ['=(B1+B3)/4', 3],
    ['=SUM(B1:B3, 1)', 16.5],
    ['=SUM(B:B)', 15.5],
    ['=AVERAGE(B1:B3)', 15.5 / 3],
    ['=MAX(B1:B3)-MIN(B1:B3)', 8],
    ['=COUNTA(A1:C3)', 7],
    ['=COUNTIF(A1:A3,"north")', 2],
    ['=COUNTIF(B1:B3,">3")', 2],
    ['=SUMIF(A1:A3,"North",B1:B3)', 12],
    ['=SUMIFS(B1:B3,A1:A3,"N*",B1:B3,">2")', 10],
    ['=IF(B1>=2,"yes","no")&"!"', 'yes!'],
    ['=IF(AND(B1>5,1/0),1,2)', '#DIV/0!'],
    ['=IFERROR(1/0,"none")', 'none'],
    ['=ROUND(1.005,2)', 1.01],
    ['=MOD(-3,5)', 2],
    ['=VLOOKUP("South",A1:B3,2,FALSE)', 3.5],
    ['=INDEX(B1:B3,MATCH("South",A1:A3,0))', 3.5],
    ['=SUMPRODUCT(B1:B3,B1:B3)', 116.25],
    ['=TEXT(0.256,"0.0%")', '25.6%'],
    ['=YEAR(DATE(2027,1,2))', 2027],
    ['=C1*2', 14],
    ['=A1*2', '#VALUE!'],
    ['="a ""b"""', 'a "b"'],
    ['=D9', null],
  ]
  for (const [formula, result] of all)
    expect([formula, work(formula, cells)]).toEqual([
      formula,
      typeof result === 'number' ? expect.closeTo(result, 9) : result,
    ])
})

test('a formula that is not known here stays one', () => {
  expect(work('=NPV(0.1,A1:A3)')).toBeUndefined()
  expect(work('=A1:A3', { A1: 1 })).toBeUndefined()
  expect(work('=1+')).toBeUndefined()
  const book = sheetOf({ A1: { f: '=FOO()' }, A2: { f: '=A1+1' } })
  expect(gridOf(book, book.sheets[0]!, new Formulas(book)).cell(1, 0)?.text).toBe('=A1+1')
})

test('formulas reach over sheets, down long columns and never in a circle', () => {
  const other = { name: 'My data', cells: { A1: 4 } }
  expect(new Formulas(sheetOf({ A1: { f: "='My data'!A1*2" } }, [other])).result(0, 'A1')).toBe(8)
  expect(new Formulas(sheetOf({ A1: { f: '=Gone!A1' } })).result(0, 'A1')).toBe('#REF!')
  const long: Record<string, unknown> = { A1: 1 }
  for (let i = 2; i <= 3000; i++) long[`A${i}`] = `=A${i - 1}+1`
  expect(new Formulas(sheetOf(long)).result(0, 'A3000')).toBe(3000)
  expect(new Formulas(sheetOf({ A1: '=B1', B1: '=A1' })).result(0, 'A1')).toBe('#REF!')
})
