import { describe, expect, it } from 'vitest'
import { blocks, fenced, grow, type Part } from '@/core/markdown'

const kinds = (source: string) => blocks(source).map((part) => part.block)
const reply = [
  '## Title',
  '',
  'Text with `a $b$ c` and $x^2$.',
  '',
  '- one',
  '',
  '  more of one',
  '- two',
  '',
  '```ts',
  'const a = 1',
  '',
  'const b = 2',
  '```',
  '',
  '| a | b |',
  '|---|---|',
  '| 1 | 2 |',
  '',
  '$$',
  'e^x',
  '',
  'y',
  '$$',
  '',
  '```mermaid',
  'graph TD',
  '```',
  '',
  '```ui chart',
  'title: x',
  '```',
  'The end',
].join('\n')

describe('blocks', () => {
  it('cuts at blank lines, but not inside code, a formula or a list', () => {
    expect(kinds(reply)).toEqual([
      'text',
      'text',
      'text',
      'code',
      'table',
      'math',
      'picture',
      'card',
      'text',
    ])
  })
  it('leaves an unfinished fence open', () => {
    expect(blocks('```ts\nconst a').at(-1)).toMatchObject({ block: 'code', closed: false })
  })
  it('reads formulas that touch Chinese text, and no prices', () => {
    expect(blocks('速度$v$很快')[0]!.text).toBe('速度\u200a$v$\u200a很快')
    expect(blocks('from $5 to $10')[0]!.text).toBe('from $5 to $10')
  })
  it('cuts a growing reply as it cuts the whole one', () => {
    let before: { source: string; parts: Part[] } | undefined
    for (let end = 1; end <= reply.length; end++) {
      const source = reply.slice(0, end)
      const parts = grow(source, before)
      expect(parts).toEqual(blocks(source, true))
      before = { source, parts }
    }
  })
  it('takes a fence apart', () => {
    expect(fenced('```ui chart\ntitle: x\n```')).toEqual({ word: 'ui chart', source: 'title: x' })
  })
})
