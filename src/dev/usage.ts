import type { ContextBreakdown } from '@shared/context'
import type { SessionMcpServer } from '@shared/mcp-insight'
import type {
  ModelRequest,
  ModelRequestsOverview,
  ModelRequestsPage,
  RequestActionKind,
} from '@shared/model-requests'
import type { SessionView } from '@shared/thread'

const MINUTE = 60_000
/** Each request: what it did, to what, its input in thousands, its output, the percent from the cache, seconds. */
const made: [RequestActionKind, string, number, number, number, number][] = [
  ['thinking', '', 38.2, 612, 88, 9],
  ['read', 'table.ts', 41, 84, 93, 3],
  ['read', 'index.ts', 44.6, 90, 92, 3],
  ['read', 'types.ts', 47.1, 92, 95, 3],
  ['search', 'toLocale', 52, 76, 91, 2],
  ['edit', 'json.ts', 58.4, 1900, 89, 26],
  ['edit', 'index.ts', 63, 1600, 93, 22],
  ['run', 'pnpm lint', 76.8, 58, 93, 2],
  ['reply', '', 82.5, 340, 93, 6],
  ['thinking', '', 88.1, 780, 94, 11],
  ['read', 'streak.ts', 97, 90, 91, 3],
  ['run', 'pnpm test', 104.6, 64, 93, 2],
  ['edit', 'json.ts', 116.3, 1100, 90, 15],
  ['run', 'pnpm test', 124, 0, 97, 0],
]
const FIRST = 9
const started = Date.now() - 12 * MINUTE
const requests = made.map(([kind, label, input, output, hit, seconds], i): ModelRequest => {
  const sentAt = started + i * 40_000
  return {
    id: `request-${i}`,
    turnId: i < FIRST ? 'turn-1' : 'turn-2',
    sentAt,
    endedAt: seconds ? sentAt + seconds * 1000 : null,
    model: 'claude-fable-5-2',
    params: [],
    requestId: null,
    stop: !seconds ? null : kind === 'reply' ? 'end_turn' : 'tool_use',
    tokens: {
      input: Math.round(input * (100 - hit) * 2),
      cacheRead: Math.round(input * hit * 10),
      cacheWrite: Math.round(input * (100 - hit) * 8),
      cacheWrite1h: null,
      output: seconds ? output : null,
      reasoning: null,
    },
    actions: [{ kind, label, count: 1 }],
    sent: [],
    received: [],
    kept: null,
    added: null,
    status: seconds ? 'done' : 'running',
    error: null,
    records: 1,
    raw: `request-${i}`,
  }
})
const sum = (of: 'input' | 'cacheRead' | 'cacheWrite' | 'output') =>
  requests.reduce((n, r) => n + (r.tokens[of] ?? 0), 0)
const totals = {
  input: sum('input'),
  cacheRead: sum('cacheRead'),
  cacheWrite: sum('cacheWrite'),
  output: sum('output'),
}
export const requestsPage: ModelRequestsPage = {
  source: 'claude',
  turns: [
    {
      id: 'turn-1',
      index: 1,
      prompt: 'Show dates in the time zone of the user',
      startedAt: started,
      requests: requests.slice(0, FIRST),
    },
    {
      id: 'turn-2',
      index: 2,
      prompt: 'Add a --json flag to the report command, with the same rows as the table.',
      startedAt: requests[FIRST]!.sentAt,
      requests: requests.slice(FIRST),
    },
  ],
  before: null,
}
export const requestsOverview: ModelRequestsOverview = {
  source: 'claude',
  requests: requests.length,
  costUsd: 1.3,
  tokens: { ...totals, cacheWrite1h: null, reasoning: null },
  system: {
    kind: 'system',
    blocks: [{ preview: 'You write code.', chars: 18_200 }],
    groups: [
      { kind: 'builtin', name: 'Built-in', tools: Array(18).fill('tool') },
      { kind: 'mcp', name: 'kettu', tools: Array(12).fill('tool') },
      { kind: 'mcp', name: 'github', tools: Array(3).fill('tool') },
    ],
    toolCount: 33,
    changes: [],
  },
  turns: null,
}
export const breakdown = (used: number, size: number): ContextBreakdown => {
  const fixed: [string, number][] = [
    ['System prompt', 4200],
    ['System tools', 14_600],
    ['MCP tools', 9100],
    ['Memory files', 6800],
    ['Skills', 3100],
  ]
  const taken = fixed.reduce((n, [, tokens]) => n + tokens, 0)
  const categories = [...fixed, ['Messages', used - taken], ['Autocompact buffer', 33_000]] as [
    string,
    number,
  ][]
  const items = (names: [string, string][]) =>
    names.map(([name, tokens]) => ({ name, detail: null, tokens }))
  return {
    model: null,
    used,
    size,
    categories: categories.map(([name, tokens]) => ({ name, tokens, share: null })),
    lists: [
      {
        name: 'Memory files',
        items: items([
          ['CLAUDE.md', '2.9k'],
          ['MEMORY.md', '2.3k'],
          ['~/.claude/CLAUDE.md', '1.6k'],
        ]),
      },
      {
        name: 'MCP tools',
        items: items([
          ['update_artifact', '1.6k'],
          ['create_session', '1.4k'],
          ['create_issue', '1.2k'],
        ]),
      },
      {
        name: 'Skills',
        items: items([
          ['test-fixer', '800'],
          ['release-notes', '700'],
        ]),
      },
    ],
    observedAt: Date.now(),
  }
}
/** What a session of this size has used so far. */
export function used(tokens: number, size = 200_000): Partial<SessionView> {
  const now = Date.now()
  const last = requests.at(-1)!.tokens
  return {
    usage: {
      used: tokens,
      size,
      cost: { amount: 1.3, currency: 'USD' },
      tokens: {
        ...totals,
        thought: null,
        total: totals.input + totals.cacheRead + totals.cacheWrite + totals.output,
      },
      cache: { lastRequestAt: now - 80_000, ttl: 60 * MINUTE },
    },
    lastRequest: {
      at: now - 80_000,
      input: last.input,
      cacheRead: last.cacheRead,
      cacheWrite: last.cacheWrite,
      output: null,
      ms: null,
    },
    speed: {
      basis: 'overall',
      last: { tokens: 1100, ms: 15_000, approx: false, firstTokenMs: 1800 },
      recent: [58, 66, 61, 72, 70, 55, 74, 68, 79, 63, 71, 73].map((rate) => ({
        rate,
        approx: false,
      })),
      turn: { since: now, tokens: 2034, ms: 29_900, requests: 5, approx: 0 },
      session: { tokens: totals.output, ms: 101_000, requests: 14, approx: 0 },
      firstToken: { ms: 22_400, requests: 14 },
    },
  }
}
const server = (
  name: string,
  state: SessionMcpServer['state'],
  more: Partial<SessionMcpServer> = {},
): SessionMcpServer => ({
  serverId: name,
  name,
  title: name,
  site: null,
  state,
  tools: null,
  tokens: null,
  off: false,
  routed: true,
  ...more,
})
export const servers = (): SessionMcpServer[] => [
  server('GitHub', { state: 'running', instances: 1 }, { tools: 3, tokens: 3200 }),
  server('docs', { state: 'running', instances: 1 }, { tools: 1, tokens: 600, project: true }),
  server('Figma', { state: 'needs-sign-in' }, { site: 'https://figma.com' }),
]
