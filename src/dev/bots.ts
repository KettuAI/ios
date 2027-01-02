import type { BotChat, BotGrant, BotRequest, BotView, BotWorkspaceEntry } from '@shared/bots'
import type { ThreadEntry } from '@shared/thread'
import { listsOf, useLists } from '@/core/net/lists'
import { says, you, type Start } from './computer'

const ago = (minutes: number) => Date.now() - minutes * 60_000
const DAY = 1440
const grant = (name: string, level: 'read' | 'write' | 'commands' | 'full'): BotGrant => ({
  kind: 'project',
  hostId: null,
  path: `/work/${name}`,
  name,
  level,
})
const chat = (id: string, title: string, at: number, more: Partial<BotChat> = {}): BotChat => ({
  id,
  kind: 'user',
  sessionId: `chat-${id}`,
  title,
  archived: false,
  createdAt: at,
  updatedAt: at,
  ...more,
})
export const work = (
  botId: string,
  id: string,
  title: string,
  project: string,
  status: BotRequest['status'],
  more: Partial<BotRequest> = {},
): BotRequest =>
  ({
    id,
    botId,
    title,
    prompt: title,
    source: { kind: 'main' },
    targetHostId: null,
    targetHostName: 'MacBook Pro',
    projectPath: `/work/${project}`,
    projectName: project,
    agentId: 'claude-code',
    sessionId: null,
    status,
    summary: null,
    error: null,
    createdAt: ago(20),
    updatedAt: ago(4),
    startedAt: ago(20),
    endedAt: null,
    archivedAt: null,
    ...more,
  }) as BotRequest
const handed = (summary: string, ok: boolean): Partial<BotRequest> => ({
  delivery: {
    summary,
    checks: [{ name: 'test', ok }],
    checksMs: 9000,
    rule: null,
    steps: [],
    base: 'dev',
    added: 40,
    removed: 8,
    files: 3,
    choice: 'pr',
    reportedAt: 0,
  } as unknown as BotRequest['delivery'],
})

/** What the best known Bot of the demo has: chats, places, services and work. */
export const dev: Partial<BotView> = {
  description:
    'Looks after the web app and its releases. Asks before it changes code, does small things at once.',
  memoryCount: 24,
  chats: [
    chat('dev', '', ago(1), { kind: 'main' }),
    chat('notes', 'Release notes for 0.3', ago(40)),
    chat('telegram', 'Telegram', ago(DAY), {
      kind: 'channel',
      channel: { channelKey: 'plugin:telegram:chat', chatId: '1', direct: true },
    }),
    chat('team', 'Team', ago(200), {
      kind: 'channel',
      channel: { channelKey: 'plugin:slack:chat', chatId: '2', chatTitle: 'Team' },
    }),
    chat('old', 'The 0.2 release', ago(9 * DAY), { archived: true }),
  ],
  channels: { 'plugin:telegram:chat': { enabled: true, replyMode: 'auto' } },
  channelReplies: [{ id: 'r', chatId: 'team' }] as BotView['channelReplies'],
  grants: [
    grant('kettu-mobile', 'commands'),
    grant('habit-tracker', 'write'),
    { kind: 'ssh', serverId: 'staging', name: 'staging', level: 'exec' },
  ],
  webhookBaseUrl: 'https://hooks.example.com/w/',
  webhooks: [
    { id: 'sentry', name: 'Sentry alert', enabled: true, maxLevel: 'read' },
    { id: 'deploy', name: 'Deployed', enabled: false, maxLevel: 'commands' },
  ] as BotView['webhooks'],
  webhookDeliveries: [
    { id: '1', webhookId: 'sentry', at: ago(38), status: 'accepted', outcome: 'opened' },
    { id: '2', webhookId: 'sentry', at: ago(44), status: 'accepted', outcome: 'joined' },
    { id: '3', webhookId: 'sentry', at: ago(61), status: 'invalid_signature' },
  ],
}
export const devWork = [
  work('dev', 'w1', 'Another port for the dev server', 'habit-tracker', 'waiting_user', {
    sessionId: 'midnight',
  }),
  work('dev', 'w2', 'See which packages can go up', 'kettu-mobile', 'running', {
    agentId: 'codex',
    sessionId: 'api',
  }),
  work('dev', 'w3', 'Write the notes for 0.3', 'kettu-mobile', 'queued', { startedAt: null }),
  work('dev', 'w4', 'Tests for time zones', 'habit-tracker', 'delivered', {
    endedAt: ago(DAY),
    sessionId: 'signin',
    ...handed('PR #205 is merged', true),
  }),
  work('dev', 'w5', 'Another chart library', 'habit-tracker', 'failed', {
    endedAt: ago(4 * DAY),
    error: 'The tests failed; the change is still in its worktree',
    ...handed('', false),
  }),
]
export const devTalk = (asked: ThreadEntry[]): Start => ({
  entries: [
    you(
      'The dev server keeps fighting over its port with other projects. Give it one of its own. And see what in kettu-mobile should go up.',
    ),
    says('Good, that is two things. I change the port myself and give the packages to Codex.'),
    says(
      'I would take port 5180. In habit-tracker I may look but not write, so I need your yes before I change it.\n\nNothing else uses that port.',
    ),
    ...asked,
  ],
})

const file = (name: string, size: number, days: number): BotWorkspaceEntry => ({
  name,
  path: name,
  kind: 'file',
  size,
  updatedAt: ago(days * DAY),
})
/** What a demo computer answers about its Bots. */
export function botAnswers(hostId: string, method: string, params: any): unknown {
  const change = (next: (bot: BotView) => BotView) => {
    const lists = listsOf(hostId)
    const bots = lists.bots.map((b) => (b.id === params.botId ? next(b) : b))
    useLists.setState({ [hostId]: { ...lists, bots } })
    return bots.find((b) => b.id === params.botId)
  }
  switch (method) {
    case 'bots.update':
      return change(
        (bot) =>
          ({
            ...bot,
            ...params.changes,
            notify: {
              waiting: true,
              done: true,
              failed: true,
              ...bot.notify,
              ...params.changes.notify,
            },
          }) as BotView,
      )
    case 'bots.setPaused':
      return change((bot) => ({ ...bot, paused: params.paused }))
    case 'bots.newChat':
      return { chatId: 'fresh', bot: change((bot) => bot) }
    case 'bots.sendMain':
    case 'bots.sendChat':
      return { sessionId: 'chat-dev' }
    case 'bots.chats':
      return { chats: (dev.chats ?? []).filter((c) => c.archived), before: null }
    case 'bots.requests':
      return { requests: [], before: null }
    case 'bots.listTargets':
      return {
        targets: [
          {
            hostId: null,
            name: 'MacBook Pro',
            platform: 'darwin',
            self: true,
            projects: listsOf(hostId).projects.map(({ path, name }) => ({ path, name })),
          },
        ],
      }
    case 'sshVault.get':
      return {
        servers: [
          { id: 'staging', name: 'staging' },
          { id: 'web', name: 'web-1' },
        ],
      }
    case 'routines.list':
      return { routines: [{ botId: 'dev' }, { botId: 'dev' }], problem: null }
    case 'bots.memoryProposals':
      return [
        {
          sessionId: 'chat-team',
          entryId: 'p1',
          title: 'Run the integration tests before a release',
          description: 'Kim said so in the team chat, so it asks you first.',
          createdAt: ago(5),
        },
      ]
    case 'bots.spaceList':
      return {
        botId: params.botId,
        displayPath: '',
        totalBytes: 2_480_000,
        notes: [file('release-plan.md', 4200, 1), file('ports.md', 800, 3)],
        inbox: [file('design.pdf', 2_400_000, 2)],
        temp: [{ ...file('out', 0, 0), kind: 'folder', itemCount: 4 }],
      }
    case 'bots.workspaceRead':
      return {
        path: params.path,
        content:
          '# Plan for 0.3\n\n1. Freeze on Thursday\n2. Notes in two languages\n3. Out on Monday',
        truncated: false,
        size: 90,
        binary: params.path.endsWith('.pdf'),
      }
    case 'bots.workspaceList':
      return { entries: [file('a.txt', 20, 0), file('b.txt', 20, 0)] }
    default:
      return undefined
  }
}
