import { describe, expect, it } from 'vitest'
import { rowsOf } from '@/core/rows'
import type { ThreadEntry } from '@shared/thread'

const user = (id: string, text: string) =>
  ({ kind: 'user', id, content: [{ type: 'text', text }] }) as ThreadEntry
const agent = (id: string, markdown: string, streaming = false) =>
  ({ kind: 'agent', id, markdown, streaming, attachments: [] }) as unknown as ThreadEntry
const tool = (id: string, more: object = {}) =>
  ({
    kind: 'tool',
    id,
    title: 'src/a.ts',
    toolKind: 'edit',
    status: 'completed',
    permission: null,
    permissionResult: null,
    locations: [{ path: 'src/a.ts' }],
    content: [{ type: 'diff', path: 'src/a.ts', oldText: 'a\n', newText: 'b\n' }],
    ...more,
  }) as unknown as ThreadEntry
const end = (id: string) =>
  ({ kind: 'turn_end', id, stopReason: 'end_turn', durationMs: 1000 }) as ThreadEntry

describe('rowsOf', () => {
  it('folds a run of steps into one row and sums up what the turn changed', () => {
    const rows = rowsOf(
      [user('u', 'hi'), tool('1'), tool('2'), agent('a', 'Done.'), end('e')],
      [],
      's',
    )
    expect(rows.map((row) => row.type)).toEqual(['user', 'work', 'md', 'changes', 'end'])
    const changes = rows.find((row) => row.type === 'changes')
    expect(changes).toMatchObject({
      files: [{ path: 'src/a.ts', added: 2, removed: 2, steps: ['1', '2'] }],
    })
  })
  it('gives a step that asks for permission a row of its own', () => {
    const rows = rowsOf(
      [tool('1'), tool('2', { permission: { options: [] }, status: 'pending' })],
      [],
      's',
    )
    expect(rows.map((row) => row.type)).toEqual(['work', 'ask'])
  })
  it('keeps the rows that did not change while a reply is written', () => {
    const done = [user('u', 'hi'), tool('1')]
    const first = rowsOf([...done, agent('a', 'One.\n\nTwo', true)], [], 's')
    const second = rowsOf([...done, agent('a', 'One.\n\nTwo more', true)], [], 's')
    expect(second.slice(0, 3)).toEqual(first.slice(0, 3))
    for (const i of [0, 1, 2]) expect(second[i]).toBe(first[i])
    expect(second[3]).not.toBe(first[3])
  })
  it('puts what is being sent last', () => {
    const rows = rowsOf(
      [user('u', 'hi')],
      [{ id: 'x', content: [{ type: 'text', text: 'next' }], known: 1 }],
      's',
    )
    expect(rows.at(-1)).toMatchObject({ key: 'x', sending: true })
  })
})
