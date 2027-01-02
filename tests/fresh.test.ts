import { beforeEach, expect, it, vi } from 'vitest'
import type { Lists } from '@/core/net/lists'

const host = vi.hoisted(() => ({
  asked: [] as [string, any][],
  answer: (async () => ({ id: 'made' })) as (method: string) => Promise<unknown>,
  state: {
    hosts: [{ id: 'mac' }, { id: 'box' }],
    connections: { mac: { state: 'online' }, box: { state: 'offline' } },
  },
}))
vi.mock('@/core/net/hosts', () => ({
  request: (_: string, method: string, params: unknown) => {
    host.asked.push([method, params])
    return host.answer(method)
  },
  useHosts: { getState: () => host.state },
}))
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { setItem: async () => {}, getItem: async () => null },
}))
const { beginFresh, frameOf, startFresh, takesBranch, useFresh, workIn } =
  await import('@/core/fresh')
const { useLists } = await import('@/core/net/lists')

const session = (id: string, projectPath: string, createdAt: number, more: object = {}) => ({
  id,
  projectPath,
  createdAt,
  updatedAt: createdAt,
  agentId: 'codex',
  origin: 'user',
  ...more,
})
const lists = (projects: string[], sessions: ReturnType<typeof session>[]) =>
  ({
    loaded: true,
    groups: [],
    bots: [],
    agents: [],
    options: {},
    projects: projects.map((path, i) => ({ path, name: path, lastOpenedAt: i })),
    sessions: Object.fromEntries(sessions.map((s) => [s.id, s])),
  }) as unknown as Lists
const seat = {
  hostId: 'mac',
  agentId: 'codex',
  options: [
    { id: 'model', name: 'Model', category: 'model', value: 'a' },
    { id: 'odd', name: 'Odd', category: 'other', value: true },
  ],
  running: false,
  key: '',
  prepared: undefined,
} as never
const says = [{ type: 'text' as const, text: 'Do it' }]
const made = () => host.asked.filter(([m]) => m === 'sessions.create').map(([, p]) => p)

beforeEach(() => {
  host.asked = []
  host.answer = async () => ({ id: 'made' })
  useFresh.setState({ hostId: 'mac', project: '/app', git: {}, bases: {}, templates: {}, slug: '' })
})

it('begins where the last session of a computer that answers was started', () => {
  useLists.setState({
    mac: lists(['/app', '/web'], [session('a', '/app', 5), session('b', '/web', 4)]),
    box: lists(['/srv'], [session('c', '/srv', 9)]),
  })
  beginFresh()
  expect(useFresh.getState()).toMatchObject({ hostId: 'mac', project: '/app', agentId: 'codex' })
  beginFresh({ hostId: 'box' })
  expect(useFresh.getState()).toMatchObject({ hostId: 'box', project: '/srv' })
  beginFresh({ hostId: 'mac', project: null })
  expect(useFresh.getState().project).toBe(null)
})
it('takes no agent along to another computer', () => {
  useFresh.setState({ agentId: 'codex', picks: { model: 'b' } })
  workIn('mac', '/web')
  expect(useFresh.getState()).toMatchObject({ agentId: 'codex', picks: { model: 'b' } })
  workIn('box', '/srv')
  expect(useFresh.getState()).toMatchObject({ agentId: '', picks: {} })
})
it('puts a branch into the frame of its project', () => {
  expect(frameOf('feat/{slug}')).toEqual({ before: 'feat/', after: '' })
  expect(frameOf('{type}/{issue}-{slug}-x')).toEqual({ before: 'feat/', after: '-x' })
  expect(frameOf('')).toEqual({ before: '', after: '' })
  expect(takesBranch(frameOf('feat/{slug}'), 'rss')).toBe(true)
  expect(takesBranch(frameOf('feat/{slug}'), 'a..b')).toBe(false)
})
it('starts in a worktree even before the checkout is read, and never in one without a repository', async () => {
  await startFresh(seat, says, true)
  useFresh.setState({
    git: {
      'mac\n/app': { repo: { root: '/app', gitDir: '' }, head: { branch: 'dev', oid: '1' } },
    } as never,
    slug: 'rss',
  })
  host.answer = async (m) =>
    m === 'sessions.create' ? { id: 'made' } : { branchTemplate: 'feat/{slug}' }
  await startFresh(seat, says, true)
  useFresh.setState({
    git: { 'mac\n/app': { repo: null, head: { branch: null, oid: null } } } as never,
  })
  await startFresh(seat, says, true)
  expect(made().map((p) => p.worktree)).toEqual([
    { base: 'HEAD' },
    { base: 'dev', branch: 'feat/rss' },
    undefined,
  ])
})
it('does not start on a branch Git would refuse', async () => {
  useFresh.setState({ slug: 'a..b', templates: { 'mac\n/app': '{slug}' } })
  await expect(startFresh(seat, says, true)).rejects.toThrow()
  expect(made()).toEqual([])
})
it('tries a start whose answer was lost under the same id, so there is one session', async () => {
  host.answer = async () => {
    throw new Error('gone')
  }
  await expect(startFresh(seat, says, false)).rejects.toThrow('gone')
  host.answer = async () => ({ id: 'made' })
  await startFresh(seat, says, false)
  await startFresh(seat, says, false)
  const [first, again, next] = made().map((p) => p.requestId)
  expect(again).toBe(first)
  expect(next).not.toBe(first)
  expect(made()[0].options).toEqual({ model: 'a' })
})
