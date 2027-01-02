import type { AgentOptions, AgentStatus, Project, SessionSummary } from '@shared/agent-host'
import type { BotView } from '@shared/bots'
import type { ProjectGroup } from '@shared/project-groups'
import type { ThreadEntry } from '@shared/thread'
import { useAccount } from '@/core/net/account'
import { useAsks } from '@/core/net/asks'
import { standIns, useHosts, type Host } from '@/core/net/hosts'
import { useLists, type Lists } from '@/core/net/lists'
import { dev, devTalk, devWork } from './bots'
import { computer, settings, did, ended, planned, says, you, type Start } from './computer'
import { showSaid } from './fresh'
import { used } from './usage'

/** Two computers with something of everything on them, to look at the pages without one. */
const MAC = 'demo-mac'
const BOX = 'demo-box'
const host = (id: string, name: string, platform: string): Host => ({
  id,
  name,
  platform,
  hostKey: '',
  version: '',
  addresses: [],
  relay: null,
})
const today = (hour: number, minute = 0) => new Date().setHours(hour, minute, 0, 0)
const ago = (minutes: number) => Date.now() - minutes * 60_000
const DAY = 1440

let count = 0
const session = (
  agentId: string,
  title: string,
  project: string,
  at: number,
  more: Partial<SessionSummary> = {},
): SessionSummary =>
  ({
    id: `demo-${++count}`,
    agentId,
    title,
    projectPath: `/work/${project}`,
    scratch: !project,
    status: 'ready',
    attention: 'none',
    permissionCount: 0,
    createdAt: at,
    updatedAt: at,
    userTurnAt: at,
    parentId: null,
    origin: 'user',
    ...more,
  }) as SessionSummary
const waiting = { status: 'awaiting_permission', permissionCount: 1 } as const
const running = (detail: string, toolKind: string, more: Partial<SessionSummary> = {}) =>
  ({
    status: 'running',
    activity: { toolKind, title: detail, detail },
    ...more,
  }) as unknown as Partial<SessionSummary>
const done = (summary: string, endedAt: number) =>
  ({ attention: 'unread', lastTurn: { endedAt, summary } }) as unknown as Partial<SessionSummary>
const project = (name: string, more: Partial<Project> = {}): Project => ({
  path: `/work/${name}`,
  name,
  missing: false,
  lastOpenedAt: ago(DAY),
  repositories: [{ path: '.', git: true }] as unknown as Project['repositories'],
  ...more,
})
const bot = (
  id: string,
  name: string,
  preset: string,
  palette: string,
  status: BotView['status'],
  more: Partial<BotView> = {},
): BotView =>
  ({
    id,
    name,
    handle: id,
    description: '',
    avatar: { kind: 'preset', preset, palette },
    agentId: 'claude-code',
    status,
    grants: [],
    memoryCount: 0,
    paused: false,
    unread: false,
    mainSessionId: `chat-${id}`,
    lastActivityAt: null,
    ...more,
  }) as BotView
const chat = (id: string, more: Partial<SessionSummary>): SessionSummary => ({
  ...session('claude-code', '', '', ago(30), more),
  id: `chat-${id}`,
  origin: 'bot_main',
  bot: { botId: id, botName: id, requestId: null } as unknown as SessionSummary['bot'],
})
const ask = (title: string, permission: object, more: object = {}): ThreadEntry[] => [
  {
    kind: 'tool',
    id: 'ask',
    title,
    toolKind: 'other',
    status: 'pending',
    content: [],
    locations: [],
    permissionResult: null,
    permission: { requestId: 'demo', options: [], ...permission },
    ...more,
  } as unknown as ThreadEntry,
]
const agent = (
  id: string,
  name: string,
  plan: string | null,
  used: [window: string, label: string, percent: number, minutes: number][],
  more: Partial<AgentStatus> = {},
): AgentStatus =>
  ({
    id,
    name,
    harnessId: id,
    harnessName: name,
    isDefault: true,
    hidden: false,
    state: 'ready',
    signIn: plan ? 'signed-in' : 'required',
    capabilities: { context: true, liveContext: true },
    account: plan && { kind: 'account', label: plan, email: 'alex@example.com' },
    limits: used.map(([window, label, usedPercent, minutes]) => ({
      window,
      label,
      usedPercent,
      resetsAt: ago(-minutes),
      state: 'ok',
      observedAt: Date.now(),
    })),
    ...more,
  }) as unknown as AgentStatus
const agents = () => [
  agent('claude-code', 'Claude Code', 'Claude Max', [
    ['five_hour', '5-hour', 72, 121],
    ['seven_day', 'Weekly', 41, 3 * DAY],
    ['seven_day_fable', 'Weekly · Fable', 18, 3 * DAY],
  ]),
  agent('codex', 'Codex', 'ChatGPT Plus', [['seven_day', 'Weekly', 64, 5 * DAY]], {
    capabilities: { contextEstimates: true } as AgentStatus['capabilities'],
  }),
  agent('antigravity', 'Antigravity', null, [], {
    apiKey: { set: false, providers: false },
  }),
]
const options = Object.fromEntries(
  ['claude-code', 'codex'].map((agentId) => [
    agentId,
    { agentId, config: settings(agentId), levels: {}, remembered: {} } as AgentOptions,
  ]),
)
const plain = [
  { id: 'yes', kind: 'allow_once', name: 'Allow' },
  { id: 'no', kind: 'reject_once', name: 'Reject' },
]
const json = `{"day":"2027-01-02","habit":"Read","streak":12}
{"day":"2027-01-02","habit":"Run","streak":3}`
/** How the known sessions start; the others open a long conversation. */
const talks = (asks: Record<string, ThreadEntry[]>): Record<string, Start> => ({
  json: {
    goes: true,
    entries: [
      you('Add a --json flag to the report command, with the same rows and columns as the table.'),
      planned([
        ['Look at the table', 'completed'],
        ['Add the --json flag', 'completed'],
        ['Run the tests', 'in_progress'],
        ['Update the help text', 'pending'],
        ['Commit', 'pending'],
      ]),
      did('read', 'src/report/table.ts', { path: 'src/report/table.ts' }),
      did('read', 'src/report/index.ts', { path: 'src/report/index.ts' }),
      did('search', 'renderTable', { out: 'src/cli.ts:14\nsrc/report/index.ts:8' }),
      did('edit', 'src/report/json.ts', {
        path: 'src/report/json.ts',
        diff: [
          '',
          "import type { Row } from './rows'\n\nexport const toJson = (rows: Row[]) =>\n  rows.map((row) => JSON.stringify(row)).join('\\n')\n",
        ],
      }),
      did('edit', 'test/report.test.ts', {
        path: 'test/report.test.ts',
        diff: [
          "it('prints a table', () => {})\n",
          "it('prints a table', () => {})\nit('prints JSON', () => {\n  expect(toJson([])).toBe('')\n})\n",
        ],
      }),
      says(
        `The report command now takes \`--json\`. It prints the same rows as the table, one object a line, so a script can read it.\n\n- Dates are ISO 8601, in the time zone of the user.\n- With no data it prints \`[]\` and exits with 0.\n\n\`\`\`json\n${json}\n\`\`\``,
      ),
      did('execute', 'pnpm test', { status: 'in_progress' }),
    ],
  },
  midnight: {
    view: used(82_000),
    entries: [
      you(
        'The streak resets at midnight UTC. It should use the time zone of the user. Open a PR when it works.',
      ),
      did('read', 'src/streaks/day.ts', { path: 'src/streaks/day.ts' }),
      did('edit', 'src/streaks/day.ts', {
        path: 'src/streaks/day.ts',
        diff: [
          'export const dayOf = (at: Date) => at.toISOString().slice(0, 10)\n',
          'export const dayOf = (at: Date, zone: string) =>\n  formatInTimeZone(at, zone, "yyyy-MM-dd")\n',
        ],
      }),
      did('execute', 'pnpm test streaks', { out: '14 passed' }),
      says(
        'The streak now starts again at midnight where the habit is kept.\n\n- Changed `streaks/day.ts` and its test; 14 tests pass.\n- Tried Tokyo and Los Angeles.\n\nIt is committed. Next I push the branch and open the PR.',
      ),
      ...asks.midnight!,
    ],
  },
  sync: {
    entries: [
      you('Plan how the phone and the computer keep the same habits.'),
      did('read', 'src/store/index.ts', { path: 'src/store/index.ts' }),
      says('Before I write the plan I need to know which way you lean.'),
      ...asks.sync!,
    ],
  },
  api: {
    view: {
      queue: [
        { id: 'q1', content: [{ type: 'text', text: 'Update the docs as well' }], at: 1 },
        { id: 'q2', content: [{ type: 'text', text: 'Open a PR once the tests pass' }], at: 2 },
        {
          id: 'q3',
          content: [{ type: 'text', text: 'Keep the title under 50 characters' }],
          at: 3,
        },
      ],
    },
    goes: true,
    entries: [
      you('Take the v1 routes out. Nobody calls them since October.'),
      did('search', 'routes/v1', { out: 'routes/index.ts:4' }),
      says('Only `routes/index.ts` still mounts them. I take them out and keep the redirects.'),
      did('edit', 'routes/v1.ts', { path: 'routes/v1.ts', status: 'in_progress' }),
    ],
  },
  signin: {
    entries: [
      you('The sign-in page is too crowded. Redo it after the new design, dark as well.'),
      did('edit', 'src/login/CodeField.tsx', {
        path: 'src/login/CodeField.tsx',
        diff: ['', 'export function CodeField() {\n  return null\n}\n'],
      }),
      did('edit', 'src/login/LoginScreen.tsx', {
        path: 'src/login/LoginScreen.tsx',
        diff: ['const steps = [Email, Code]\n', 'const form = <CodeField />\n'],
      }),
      did('execute', 'pnpm test login', { out: '18 passed' }),
      says(
        'The sign-in page is new: mail and code are one step, and the keyboard no longer hides the button.\n\n| | Before | Now |\n|---|---|---|\n| Steps | 3 | 1 |\n| Fields | 4 | 2 |\n| Height | 812 | 540 |',
      ),
      ended(6.2),
    ],
  },
  'chat-dev': devTalk(asks.dev!),
  plan: {
    entries: [
      you('Write a plan for the export to CSV first.'),
      did('read', 'src/report/index.ts', { path: 'src/report/index.ts' }),
      ...asks.plan!,
    ],
  },
})

export function showDemo(): void {
  const lists = (more: Partial<Lists>): Lists => ({
    loaded: true,
    projects: [],
    groups: [],
    sessions: {},
    bots: [],
    work: [],
    agents: agents(),
    options,
    ...more,
  })
  const byId = (all: SessionSummary[]) => Object.fromEntries(all.map((s) => [s.id, s]))
  const midnight = session('claude-code', 'Fix the midnight streak', 'habit-tracker', ago(1), {
    ...waiting,
    id: 'midnight',
  })
  const sync = session('codex', 'Plan the sync', 'habit-tracker', ago(9), {
    ...waiting,
    id: 'sync',
  })
  const mac = [
    midnight,
    sync,
    session(
      'claude-code',
      'Add JSON to the report',
      'habit-tracker',
      ago(6),
      running('pnpm test', 'execute', {
        id: 'json',
        plan: { done: 3, total: 5 } as SessionSummary['plan'],
      }),
    ),
    session(
      'codex',
      'Clean up the old API',
      'billing-api',
      ago(8),
      running('/work/billing-api/routes/v1.ts', 'edit', { id: 'api', turnStartedAt: ago(8) }),
    ),
    session('antigravity', 'Redo the sign-in page', 'kettu-mobile', today(0, 20), {
      id: 'signin',
      ...done('Changed 6 files, all tests pass', today(0, 20)),
    }),
    session(
      'codex',
      'Weekly habit grid',
      'habit-tracker',
      today(0, 12),
      done('PR #208 is open and ready to merge', today(0, 12)),
    ),
    session(
      'claude-code',
      'Sort the settings',
      'habit-tracker',
      ago(DAY),
      done('Settings are in four groups now', ago(DAY)),
    ),
    session('claude-code', 'Open a session from a push', 'kettu-mobile', ago(DAY)),
    session('codex', 'New words for the landing page', 'landing-page', ago(3 * DAY)),
    session('claude-code', 'Export to CSV', 'notes', ago(6 * DAY), { id: 'plan' }),
    session('claude-code', 'Notes of the meeting', 'notes', ago(5 * DAY)),
    session('claude-code', 'Explain a pattern', '', ago(4 * DAY)),
    chat('dev', waiting),
    chat('notes', done('A first version is written', ago(40))),
    chat('telegram', {}),
    chat('argus', done('The night watch found nothing', today(0, 5))),
  ]
  const box = [
    session('claude-code', 'Back up every night', 'home-server', ago(4 * DAY)),
    chat('ops', running('docker system df', 'execute')),
  ]
  useHosts.setState({
    ready: true,
    hosts: [host(MAC, 'MacBook Pro', 'darwin'), host(BOX, 'build-box', 'linux')],
    connections: {
      [MAC]: { state: 'online', via: 'direct' },
      [BOX]: { state: 'online', via: 'relay' },
    },
  })
  useAccount.setState({
    ready: true,
    profile: { id: 'demo', email: 'alex@example.com', name: 'Alex', avatarUrl: null },
  })
  useLists.setState({
    [MAC]: lists({
      projects: [
        project('habit-tracker', { pinnedAt: 1, pinScope: 'sidebar' }),
        project('kettu-mobile', { groupId: 'work' }),
        project('billing-api', { groupId: 'work' }),
        project('landing-page', { groupId: 'work' }),
        project('notes', { groupId: 'own', repositories: [] }),
      ],
      groups: [
        { id: 'work', name: 'Work', order: 0 },
        { id: 'own', name: 'Personal', order: 1 },
      ] satisfies ProjectGroup[],
      sessions: byId(mac),
      bots: [
        bot('dev', 'Dev', 'rabbit', 'plum', 'needs_you', dev),
        bot('argus', 'Argus', 'whale', 'indigo', 'idle', {
          unread: true,
          lastActivityAt: today(0, 5),
        }),
        bot('scout', 'Scout', 'fox', 'fox', 'idle', { mainSessionId: null }),
      ],
      work: devWork,
    }),
    [BOX]: lists({
      projects: [project('home-server')],
      sessions: byId(box),
      bots: [bot('ops', 'Ops', 'bear', 'sage', 'running')],
    }),
  })
  const asks: Record<string, ThreadEntry[]> = {
    midnight: ask(
      'git push -u origin fix/streak-reset',
      {
        options: [...plain, { id: 'always', kind: 'allow_always', name: 'Always allow git push' }],
        risk: 'risky',
      },
      { toolKind: 'execute', description: 'Push the branch to GitHub' },
    ),
    dev: ask(
      '',
      { options: plain },
      {
        toolKind: 'edit',
        locations: [{ path: 'vite.config.ts' }],
        content: [
          {
            type: 'diff',
            path: 'vite.config.ts',
            oldText: '  server: { port: 5173 },\n',
            newText: '  server: { port: 5180, strictPort: true },\n',
          },
        ],
      },
    ),
    sync: ask('', {
      questions: [
        {
          question: 'Where does the truth live when both changed a habit?',
          header: 'Conflict',
          multiSelect: false,
          allowsText: true,
          options: [
            { label: 'The later change wins', description: 'Simple, and a change can be lost' },
            { label: 'Ask the user', description: 'Nothing is lost, and there is more to tap' },
            { label: 'Merge field by field', description: 'Needs a history for every field' },
          ],
        },
        {
          question: 'Which of these sync first?',
          header: 'Scope',
          multiSelect: true,
          allowsText: true,
          options: [
            { label: 'Habits', description: '' },
            { label: 'Streaks', description: '' },
            { label: 'Settings', description: '' },
          ],
        },
      ],
    }),
    plan: ask('Plan', {
      plan: {
        previous: null,
        markdown:
          '# Export to CSV\n\n1. Read the rows from `rows.ts`, as the table does.\n2. Write `csv.ts` with quotes around commas and line breaks.\n3. Add `--csv` to the command and a test for each.\n\nNothing else changes.',
      },
      options: [
        { id: 'yes', kind: 'allow_once', name: 'Go ahead' },
        { id: 'edits', kind: 'allow_always', name: 'Go ahead, accept edits' },
        { id: 'no', kind: 'reject_once', name: 'Change the plan', note: true },
      ],
    }),
  }
  showSaid()
  standIns.set(MAC, computer(MAC, talks(asks)))
  standIns.set(BOX, computer(BOX, {}))
  useAsks.setState({
    [`${MAC}/midnight`]: asks.midnight!,
    [`${MAC}/sync`]: asks.sync!,
    [`${MAC}/chat-dev`]: asks.dev!,
  })
}
