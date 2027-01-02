import { describe, expect, it, vi } from 'vitest'
import type { SessionSummary } from '@shared/agent-host'
import type { ThreadEntry } from '@shared/thread'
import { homeOf } from '@/core/home'
import { askOf } from '@/core/net/asks'
import type { Lists } from '@/core/net/lists'
import app from '../package.json'
import harmony from '../harmony/package.json'

// Nothing here asks a computer.
vi.mock('@/core/net/hosts', () => ({ request: vi.fn(), useHosts: vi.fn() }))

const session = (id: string, more: object = {}): SessionSummary =>
  ({
    id,
    agentId: 'claude-code',
    title: id,
    projectPath: '/work/app',
    status: 'ready',
    attention: 'none',
    permissionCount: 0,
    updatedAt: 1,
    origin: 'user',
    parentId: null,
    ...more,
  }) as unknown as SessionSummary
const lists = (...all: SessionSummary[]): Lists => ({
  loaded: true,
  projects: [],
  groups: [],
  sessions: Object.fromEntries(all.map((s) => [s.id, s])),
  bots: [],
  work: [],
  agents: [],
  options: {},
})
const ids = (places: { session: SessionSummary }[]) => places.map((p) => p.session.id)

describe('home', () => {
  const all = {
    a: lists(
      session('waits', { status: 'awaiting_permission', permissionCount: 1 }),
      session('works', { status: 'running' }),
      session('done', { attention: 'unread', lastTurn: { endedAt: 1, summary: 'ok' } }),
      session('read'),
      session('away', { attention: 'unread', archivedAt: 1 }),
    ),
    b: lists(session('other', { status: 'running' })),
  }
  it('puts each session in one place, over every computer', () => {
    const home = homeOf(all)
    expect(ids(home.asks)).toEqual(['waits'])
    expect(ids(home.running).sort()).toEqual(['other', 'works'])
    expect(ids(home.news)).toEqual(['done'])
  })
  it('keeps to one computer when one is chosen', () => {
    expect(ids(homeOf(all, 'b').running)).toEqual(['other'])
    expect(homeOf(all, 'b').asks).toEqual([])
  })
})

describe('a request', () => {
  const options = [
    { id: 'y', kind: 'allow_once', name: 'Allow' },
    { id: 'n', kind: 'reject_once', name: 'Reject' },
  ]
  const ask = (permission: object, more: object = {}) =>
    askOf({
      kind: 'tool',
      id: 'x',
      title: 'rm -rf build',
      toolKind: 'execute',
      status: 'pending',
      content: [],
      locations: [],
      permissionResult: null,
      permission: { requestId: 'r', options, ...permission },
      ...more,
    } as unknown as ThreadEntry)
  it('is settled from a list only when it is safe', () => {
    expect(ask({ risk: 'safe' }).quick).toEqual({ requestId: 'r', yes: 'y', no: 'n' })
    expect(ask({}).quick).not.toBeNull()
    for (const risky of [
      { risk: 'risky' },
      { risk: 'destructive' },
      { risky: true },
      { mustAsk: true },
    ])
      expect(ask(risky).quick).toBeNull()
  })
  it('is never settled from a list when there is something to read or to choose', () => {
    expect(ask({ plan: { markdown: '# Plan', previous: null } }).quick).toBeNull()
    expect(ask({ questions: [{ question: 'Which?', options: [] }] }).quick).toBeNull()
    expect(ask({ options: options.slice(0, 1) }).quick).toBeNull()
  })
})

it('calls itself by one version on the three systems', () => {
  expect(harmony.version).toBe(app.version)
})
