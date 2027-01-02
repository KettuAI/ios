import type { SessionSummary } from '@shared/agent-host'
import type { ConfigOption } from '@shared/config-option'
import {
  applyPatches,
  threadFromSnapshot,
  type Patch,
  type PlanItem,
  type QueuedPrompt,
  type SessionView,
  type ThreadEntry,
  type ThreadState,
  type ToolEntry,
  type ToolKind,
  type UserContent,
} from '@shared/thread'
import { useAsks } from '@/core/net/asks'
import { listsOf, onListEvent, putSummary } from '@/core/net/lists'
import { onPatches } from '@/core/net/threads'
import { setsUp, started } from './fresh'
import { machine } from './machine'
import { turn, TURNS, type Entry } from './thread'
import { breakdown, requestsOverview, requestsPage, servers, used } from './usage'

/** A page of a long conversation, as a computer cuts it. */
const PAGE = 120
const EPOCH = 'demo'
let made = 0
const id = (kind: string) => `${kind}-${++made}`

export const you = (text: string): ThreadEntry => ({
  kind: 'user',
  id: id('you'),
  content: [{ type: 'text', text }],
})
export const says = (markdown: string): ThreadEntry => ({
  kind: 'agent',
  id: id('says'),
  markdown,
  streaming: false,
  attachments: [],
})
export const ended = (minutes: number): ThreadEntry =>
  ({
    kind: 'turn_end',
    id: id('end'),
    stopReason: 'end_turn',
    durationMs: minutes * 60_000,
  }) as ThreadEntry
export const planned = (items: [string, PlanItem['status']][]): ThreadEntry => ({
  kind: 'plan',
  id: id('plan'),
  items: items.map(([content, status]) => ({ content, status })) as PlanItem[],
})
/** One step: what it did, to which file, and what came of it. */
export const did = (
  toolKind: ToolKind,
  title: string,
  more: {
    path?: string
    diff?: [old: string, now: string]
    out?: string
  } & Partial<ToolEntry> = {},
): ThreadEntry => {
  const { path, diff, out, ...rest } = more
  return {
    kind: 'tool',
    id: id('did'),
    title,
    toolKind,
    status: 'completed',
    permission: null,
    permissionResult: null,
    locations: path ? [{ path }] : [],
    content: [
      ...(diff && path
        ? [{ type: 'diff' as const, path, oldText: diff[0], newText: diff[1] }]
        : []),
      ...(out ? [{ type: 'markdown' as const, markdown: '```\n' + out + '\n```' }] : []),
    ],
    ...(toolKind === 'execute' ? { rawInput: title } : {}),
    ...rest,
  } as ThreadEntry
}

const kinds: Record<string, ToolKind> = {
  read: 'read',
  search: 'search',
  edit: 'edit',
  execute: 'execute',
  report: 'other',
}
function entryOf(entry: Entry): ThreadEntry {
  switch (entry.kind) {
    case 'user':
      return { kind: 'user', id: entry.id, content: [{ type: 'text', text: entry.text }] }
    case 'ended':
      return {
        kind: 'notice',
        id: entry.id,
        severity: 'info',
        title: `${entry.agent} finished ${entry.title}`,
        restarted: true,
      }
    case 'session_message':
      return {
        kind: 'session_message',
        id: entry.id,
        senderId: 'demo-1',
        content: [{ type: 'text', text: entry.text }],
      }
    case 'thought':
      return { ...entry, streaming: false }
    case 'agent':
      return { ...entry, attachments: [] }
    case 'subagent':
    case 'session_started':
      return {
        kind: entry.kind,
        id: entry.id,
        sessionId: `demo-${entry.which + 1}`,
        after: null,
      } as ThreadEntry
    case 'turn_end':
      return {
        kind: 'turn_end',
        id: entry.id,
        stopReason: 'end_turn',
        durationMs: entry.seconds * 1000,
      }
    case 'tool':
      return {
        ...(did(kinds[entry.tool]!, entry.title, {
          ...(entry.file ? { path: entry.file } : {}),
          ...(entry.diff ? { diff: [entry.diff.old, entry.diff.new] as [string, string] } : {}),
          ...(entry.output ? { out: entry.output } : {}),
        }) as ToolEntry),
        id: entry.id,
        status: entry.status,
      }
  }
}

const option = (
  optionId: string,
  name: string,
  category: ConfigOption['category'],
  choices: string[],
  value: string,
): ConfigOption => ({
  id: optionId,
  name,
  category,
  type: 'select',
  value,
  choices: choices.map((name, i) => ({
    value: name,
    name,
    ...(category === 'model' && i > 3 ? { older: true as const } : {}),
  })),
})
export const settings = (agentId: string): ConfigOption[] => [
  option(
    'mode',
    'Permissions',
    'mode',
    ['Ask', 'Accept edits', 'Plan', 'Auto', 'Full access'],
    'Ask',
  ),
  ...(agentId === 'codex'
    ? [
        option(
          'model',
          'Model',
          'model',
          ['GPT-5.6 Sol', 'GPT-5.6 Terra', 'GPT-5.6 Luna', 'GPT-5.5'],
          'GPT-5.6 Sol',
        ),
        option('effort', 'Effort', 'thought_level', ['Low', 'Medium', 'High'], 'Medium'),
        option('service-tier', 'Speed', 'model_config', ['Standard', 'Fast'], 'Standard'),
      ]
    : [
        option(
          'model',
          'Model',
          'model',
          [
            'Fable 5.2',
            'Opus 5.6',
            'Sonnet 5.6',
            'Haiku 5.5',
            'Fable 5.1',
            'Opus 5.5',
            'Sonnet 5.5',
          ],
          'Fable 5.2',
        ),
        option('effort', 'Effort', 'thought_level', ['Low', 'Medium', 'High', 'Max'], 'High'),
        {
          id: 'ultracode',
          name: 'Ultracode',
          description: 'Plans, splits the work and checks it',
          category: 'other',
          type: 'boolean',
          value: false,
        } satisfies ConfigOption,
      ]),
]

interface Talk {
  state: ThreadState
  seq: number
  timer?: ReturnType<typeof setTimeout>
}
/** What a demo session starts with; any other opens a long conversation made up for it. */
export interface Start {
  entries: ThreadEntry[]
  view?: Partial<SessionView>
  /** It goes on by itself from here while it is looked at. */
  goes?: boolean
}

/** Answers like a computer does, from what is kept here: every page works as it would with a real one. */
export function computer(hostId: string, starts: Record<string, Start>) {
  const talks = new Map<string, Talk>()
  let given = servers()
  const itself = machine(hostId)
  const summaryOf = (sessionId: string) => listsOf(hostId).sessions[sessionId]
  const talkOf = (sessionId: string): Talk => {
    const known = talks.get(sessionId)
    if (known) return known
    const summary = summaryOf(sessionId)
    const start = starts[sessionId]
    const entries =
      start?.entries ?? Array.from({ length: TURNS }, (_, n) => turn(n).map(entryOf)).flat()
    const session = {
      id: sessionId,
      agentId: summary?.agentId ?? 'claude-code',
      projectPath: summary?.projectPath ?? '',
      status: summary?.status ?? 'ready',
      title: summary?.title ?? null,
      config: settings(summary?.agentId ?? 'claude-code'),
      commands: [
        { name: 'review', description: 'Review the changes' },
        { name: 'compact', description: 'Make room in the context' },
      ],
      ...used(124_000),
      error: null,
      turnStartedAt: summary?.turnStartedAt ?? null,
      queue: [],
      queuePaused: false,
      origin: summary?.origin ?? 'user',
      ...start?.view,
    } as unknown as SessionView
    const talk = {
      state: threadFromSnapshot({ session, entries, seq: 0 }),
      seq: 0,
    }
    talks.set(sessionId, talk)
    return talk
  }
  const change = (sessionId: string, more: Partial<SessionSummary>) => {
    const summary = summaryOf(sessionId)
    if (summary) putSummary(hostId, { ...summary, ...more, updatedAt: Date.now() })
  }
  const tell = (sessionId: string, patches: Patch[]) => {
    const talk = talkOf(sessionId)
    talk.state = applyPatches(talk.state, patches)
    onPatches(hostId, { sessionId, seq: ++talk.seq, epoch: EPOCH, patches })
  }
  const update = (sessionId: string, changes: Partial<SessionView>) => {
    tell(sessionId, [{ op: 'session.update', changes }])
    if (changes.status)
      change(sessionId, {
        status: changes.status,
        permissionCount: changes.status === 'awaiting_permission' ? 1 : 0,
      })
  }
  const rest = (sessionId: string) => {
    clearTimeout(talkOf(sessionId).timer)
    const { state } = talkOf(sessionId)
    const open = state.order
      .slice(-4)
      .map((e) => state.byId[e]!)
      .filter((e) => e.kind === 'agent' && e.streaming)
    for (const e of open)
      tell(sessionId, [{ op: 'entry.update', id: e.id, changes: { streaming: false } as never }])
    const [next, ...queue] = state.session.queue
    if (next && !state.session.queuePaused) {
      update(sessionId, { queue })
      say(sessionId, next.content)
    } else update(sessionId, { status: 'ready', turnStartedAt: null })
  }
  /** A turn at an agent's pace: steps of 600 ms, replies of 16 characters every 50 ms. */
  const play = (sessionId: string, entries: ThreadEntry[]) => {
    const talk = talkOf(sessionId)
    const then = (ms: number, run: () => void) => (talk.timer = setTimeout(run, ms))
    let at = 0
    const step = () => {
      const entry = entries[at++]
      if (!entry) return rest(sessionId)
      if (entry.kind === 'tool') {
        tell(sessionId, [
          { op: 'entry.add', entry: { ...entry, status: 'in_progress', content: [] } },
        ])
        then(600, () => {
          const { status, content } = entry
          tell(sessionId, [
            { op: 'entry.update', id: entry.id, changes: { status, content } as never },
          ])
          then(150, step)
        })
      } else if (entry.kind === 'agent') {
        let written = 0
        tell(sessionId, [{ op: 'entry.add', entry: { ...entry, markdown: '', streaming: true } }])
        const write = () => {
          const text = entry.markdown.slice(written, (written += 16))
          if (text) tell(sessionId, [{ op: 'entry.appendText', id: entry.id, text }])
          if (text) return void then(50, write)
          tell(sessionId, [
            { op: 'entry.update', id: entry.id, changes: { streaming: false } as never },
          ])
          then(150, step)
        }
        then(50, write)
      } else {
        tell(sessionId, [{ op: 'entry.add', entry }])
        then(150, step)
      }
    }
    update(sessionId, { status: 'running', turnStartedAt: Date.now() })
    then(400, step)
  }
  let turns = TURNS
  const say = (sessionId: string, content: UserContent[]) => {
    tell(sessionId, [{ op: 'entry.add', entry: { kind: 'user', id: id('you'), content } }])
    play(
      sessionId,
      turn(turns++)
        .slice(1)
        .map((e) => entryOf({ ...e, id: id(e.kind) })),
    )
  }
  const settle = (sessionId: string, requestId: string, yes: boolean, note?: string) => {
    const { state } = talkOf(sessionId)
    const entry = state.order
      .map((e) => state.byId[e]!)
      .find((e) => e.kind === 'tool' && e.permission?.requestId === requestId)
    if (!entry) throw Object.assign(new Error('Answered elsewhere'), { code: 'not_found' })
    const changes = {
      permission: null,
      permissionResult: yes ? 'allowed' : 'rejected',
      status: yes ? 'completed' : 'failed',
    }
    tell(sessionId, [{ op: 'entry.update', id: entry.id, changes: changes as never }])
    useAsks.setState({ [`${hostId}/${sessionId}`]: [] })
    if (note) tell(sessionId, [{ op: 'entry.add', entry: you(note) }])
    play(sessionId, [
      says(yes ? 'Thanks, that went through. Nothing else is open.' : 'All right, I leave it.'),
      ended(0.2),
    ])
  }

  return async (method: string, params: any): Promise<unknown> => {
    const sessionId: string = params?.sessionId
    await new Promise((done) => setTimeout(done, method === 'sessions.open' ? 120 : 60))
    switch (method) {
      case 'sessions.open': {
        const { state, seq } = talkOf(sessionId)
        const from = Math.max(0, state.order.length - PAGE)
        return {
          session: state.session,
          entries: state.order.slice(from).map((e) => state.byId[e]),
          seq,
          epoch: EPOCH,
          older: from || null,
          plan: null,
        }
      }
      case 'sessions.page': {
        const { state } = talkOf(sessionId)
        const from = Math.max(0, params.before - PAGE)
        return {
          entries: state.order.slice(from, params.before).map((e) => state.byId[e]),
          older: from || null,
        }
      }
      case 'sessions.prompt':
        return say(sessionId, params.content)
      case 'sessions.send':
      case 'sessions.queue': {
        const item = { id: id('next'), content: params.content, at: Date.now() } as QueuedPrompt
        update(sessionId, { queue: [...talkOf(sessionId).state.session.queue, item] })
        return { itemId: item.id }
      }
      case 'sessions.unqueue':
        return update(sessionId, {
          queue: talkOf(sessionId).state.session.queue.filter((q) => q.id !== params.itemId),
        })
      case 'sessions.sendNow': {
        const { queue } = talkOf(sessionId).state.session
        const now = queue.find((q) => q.id === params.itemId)!
        clearTimeout(talkOf(sessionId).timer)
        update(sessionId, { queue: queue.filter((q) => q !== now) })
        return say(sessionId, now.content)
      }
      case 'sessions.cancel':
        update(sessionId, { queuePaused: talkOf(sessionId).state.session.queue.length > 0 })
        return rest(sessionId)
      case 'sessions.resumeQueue':
        update(sessionId, { queuePaused: false })
        return rest(sessionId)
      case 'sessions.setConfigOption':
        return update(sessionId, {
          config: talkOf(sessionId).state.session.config.map((o) =>
            o.id === params.optionId ? { ...o, value: params.value } : o,
          ),
        })
      case 'sessions.switchAgent': {
        const agentId: string = params.agentId
        change(sessionId, { agentId } as Partial<SessionSummary>)
        update(sessionId, {
          agentId,
          config: settings(agentId).map((o) => ({ ...o, value: params.options[o.id] ?? o.value })),
        } as Partial<SessionView>)
        return say(sessionId, params.content)
      }
      case 'sessions.context': {
        const usage = talkOf(sessionId).state.session.usage!
        return breakdown(usage.used, usage.size)
      }
      case 'sessions.contextEstimates':
        return {
          skills: [
            { name: 'test-fixer', tokens: 820 },
            { name: 'release-notes', tokens: 640 },
          ],
          mcpServers: [{ name: 'github', tokens: 3200 }],
        }
      case 'sessions.modelRequests':
        return requestsPage
      case 'sessions.modelRequestsOverview':
        return requestsOverview
      case 'sessions.modelRequestRaw':
        return { records: [{ id: params.raw }], folded: false }
      case 'sessions.mcpServers':
        return given
      case 'sessions.mcpServer':
        given = given.map((s) =>
          s.serverId === params.serverId ? { ...s, off: params.action === 'off' } : s,
        )
        return
      case 'permissions.respond':
        return settle(sessionId, params.requestId, !/no|reject/.test(params.optionId), params.note)
      case 'sessions.rename':
        return change(sessionId, { title: params.title })
      case 'sessions.pin':
        return change(sessionId, { pinnedAt: params.pinned ? Date.now() : null })
      case 'sessions.archive':
      case 'sessions.delete':
        return onListEvent(hostId, { type: 'session.removed', sessionId } as never)
      case 'sessions.create': {
        const summary = started(params)
        putSummary(hostId, summary)
        setTimeout(() => void say(summary.id, params.prompt), 400)
        return summary
      }
      default:
        return setsUp(hostId, method, params) ?? itself(method, params)
    }
  }
}
