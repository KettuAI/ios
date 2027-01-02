import type { ThreadEntry, ToolKind, UserContent } from '@shared/thread'
import { turn, TURNS, type Entry } from './thread'
import { useLists } from '@/core/net/lists'
import { useThreads, type Replica } from '@/core/net/threads'

/** The test conversation as if a computer had it, to try the list without one and to measure it. */
export const DEMO = 'demo'
const KEY = `${DEMO}/${DEMO}`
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
        sessionId: `demo-${entry.which}`,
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
        kind: 'tool',
        id: entry.id,
        title: entry.title,
        toolKind: kinds[entry.tool]!,
        status: entry.status,
        permission: null,
        permissionResult: null,
        locations: entry.file ? [{ path: entry.file }] : [],
        content: [
          ...(entry.diff
            ? [
                {
                  type: 'diff' as const,
                  path: entry.file!,
                  oldText: entry.diff.old,
                  newText: entry.diff.new,
                },
              ]
            : []),
          ...(entry.output
            ? [{ type: 'markdown' as const, markdown: '```\n' + entry.output + '\n```' }]
            : []),
        ],
        ...(entry.tool === 'execute' ? { rawInput: entry.title } : {}),
      }
  }
}

const view = (status: string) =>
  ({
    id: DEMO,
    agentId: 'claude-code',
    projectPath: '/demo/habit-tracker',
    status,
    title: 'Demo session',
    config: [],
    commands: [],
    usage: null,
    queue: [],
    queuePaused: false,
  }) as never
const put = (next: Partial<Replica>) =>
  useThreads.setState((all) => ({ [KEY]: { ...all[KEY]!, ...next } }))
let order: string[] = []
let byId: Record<string, ThreadEntry> = {}
let next = TURNS
let timer: ReturnType<typeof setTimeout> | undefined
const show = (status: 'ready' | 'running') => put({ state: { session: view(status), order, byId } })
const add = (entry: ThreadEntry) => {
  if (!byId[entry.id]) order = [...order, entry.id]
  byId = { ...byId, [entry.id]: entry }
}

export function openDemo(): void {
  if (useThreads.getState()[KEY]?.state) return
  const all = Array.from({ length: TURNS }, (_, n) => turn(n).map(entryOf)).flat()
  order = all.map((e) => e.id)
  byId = Object.fromEntries(all.map((e) => [e.id, e]))
  const names = [
    'Find every caller of formatRow',
    'Check the JSON shape',
    'Run the report tests',
    'Update the README',
  ]
  const sessions = Object.fromEntries(
    names.map((title, i) => [
      `demo-${i}`,
      {
        id: `demo-${i}`,
        agentId: 'claude-code',
        title,
        status: 'ready',
        attention: 'none',
        origin: 'subagent',
        projectPath: '',
        updatedAt: 0,
      },
    ]),
  )
  useLists.setState({
    [DEMO]: {
      loaded: true,
      projects: [],
      sessions: sessions as never,
      bots: [],
      agents: [],
      options: {},
    },
  })
  useThreads.setState({
    [KEY]: {
      state: { session: view('ready'), order, byId },
      seq: 0,
      older: null,
      loadingOlder: false,
      plan: null,
      error: null,
      sending: [],
      clock: 0,
    },
  })
}

export function stopDemo(): void {
  clearTimeout(timer)
  for (const id of order.slice(-3)) {
    const e = byId[id]!
    if (e.kind === 'agent' && e.streaming) byId = { ...byId, [id]: { ...e, streaming: false } }
  }
  if (useThreads.getState()[KEY]) show('ready')
}

/** The message goes up at once, then a turn is played at an agent's pace: steps 600 ms long and
 *  150 ms apart, replies 16 characters every 50 ms, as the native app's stream bench does. */
export function playDemo(content: UserContent[]): void {
  stopDemo()
  const n = next++
  add({ kind: 'user', id: `you-${n}`, content })
  const entries = turn(n).slice(1)
  let at = 0
  const then = (ms: number, run: () => void) => (timer = setTimeout(run, ms))
  const step = () => {
    const from = entries[at++]
    if (!from) return show('ready')
    const entry = entryOf(from)
    if (entry.kind === 'tool') {
      add({ ...entry, status: 'in_progress', content: [] })
      then(600, () => {
        add(entry)
        show('running')
        then(150, step)
      })
    } else if (entry.kind === 'agent') {
      let written = 0
      const write = () => {
        written += 16
        const done = written >= entry.markdown.length
        add(
          done ? entry : { ...entry, markdown: entry.markdown.slice(0, written), streaming: true },
        )
        show('running')
        then(done ? 150 : 50, done ? step : write)
      }
      then(150, write)
    } else {
      add(entry)
      then(150, step)
    }
    show('running')
  }
  show('running')
  then(300, step)
}
