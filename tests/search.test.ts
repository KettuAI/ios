import { expect, it, vi } from 'vitest'
import type { Lists } from '@/core/net/lists'
import { find } from '@/core/search'

vi.mock('@/core/net/hosts', () => ({ request: vi.fn(), useHosts: vi.fn(), nameOf: vi.fn() }))

const session = (id: string, title: string, updatedAt: number, more: object = {}) => ({
  id,
  title,
  updatedAt,
  agentId: 'codex',
  projectPath: '/work/app',
  origin: 'user',
  ...more,
})
const lists = {
  loaded: true,
  groups: [],
  agents: [],
  options: {},
  projects: [
    { path: '/work/app', name: 'App', lastOpenedAt: 1 },
    { path: '/work/old', name: 'Old app', lastOpenedAt: 2, archivedAt: 3 },
  ],
  bots: [{ id: 'b', name: 'Dev', handle: 'dev', mainSessionId: 'chat' }],
  sessions: {
    a: session('a', 'Résumé of the week', 1),
    b: session('b', 'Crash in the app', 2),
    c: session('c', 'Something else', 9),
    d: session('d', 'App, put away', 9, { archivedAt: 1 }),
    chat: session('chat', 'main', 3, { origin: 'bot_main', botId: 'b' }),
  },
} as unknown as Lists
const hit = (sessionId: string, snippet: string) => ({ sessionId, snippet }) as never
const names = (words: string[], said = {}) =>
  find(words, { mac: lists }, said).sessions.map((f) => `${f.place.session.id}${f.said ? '*' : ''}`)

it('finds names first, then what was said, and nothing that was put away', () => {
  expect(names(['app'], { mac: [hit('c', 'the app is'), hit('b', 'app')] })).toEqual(['b', 'c*'])
  expect(find(['app'], { mac: lists }, {}).projects.map((p) => p.project.name)).toEqual(['App'])
  expect(names(['resume'])).toEqual(['a'])
  expect(names(['crash', 'app'])).toEqual(['b'])
  expect(names([])).toEqual([])
})
it('finds a Bot by its name, and its chat by what was said there', () => {
  expect(find(['dev'], { mac: lists }, {}).bots).toHaveLength(1)
  expect(names(['dev'])).toEqual([])
  expect(names(['deploy'], { mac: [hit('chat', 'deploy it')] })).toEqual(['chat*'])
})
