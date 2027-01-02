import { t, type Text } from '@/i18n'
import type { ContentRef, QuestionEnd, ThreadEntry, ToolEntry, UserContent } from '@shared/thread'
import type { Sending } from './net/threads'
import { blocks, grow, type Block, type Part } from './markdown'
import { changesOf, type FileChange, type Step } from './tools'

export type Row =
  | { type: 'user'; key: string; content: UserContent[]; sending?: boolean; label?: string }
  | { type: 'work'; key: string; steps: Step[] }
  | { type: 'ask'; key: string; entry: ToolEntry }
  | { type: 'answered'; key: string; entry: ToolEntry; end?: QuestionEnd | null }
  | {
      type: 'md'
      key: string
      markdown: string
      streaming: boolean
      block: Block
      /** Where it is in a bubble that several of these make up, in a chat drawn with bubbles. */
      at?: Place
    }
  | { type: 'card'; key: string; markdown: string; done: boolean; said: string | null }
  | { type: 'picture'; key: string; markdown: string }
  | { type: 'images'; key: string; refs: ContentRef[] }
  | { type: 'session'; key: string; sessionId: string; lead?: string }
  | { type: 'from'; key: string; senderId: string | null; content: UserContent[] }
  | { type: 'changes'; key: string; files: FileChange[] }
  | {
      type: 'notice'
      key: string
      severity: 'info' | 'warning' | 'error'
      title: string
      text?: string
    }
  | { type: 'divider'; key: string; text: string; busy?: boolean }
  | { type: 'artifact'; key: string; artifactId: string; title: string; note: string }
  | { type: 'other'; key: string; title: string; note: string; waiting: boolean }
  | { type: 'status'; key: string; text: string; since: number | null }
  | { type: 'end'; key: string; ms: number; markdown: string; stopped: string | null }

export interface Place {
  first: boolean
  last: boolean
}
const placed = new WeakMap<Row, Row>()
const entryKey = ({ key }: Row) => key.slice(0, key.lastIndexOf('/'))
/** The same rows, each part of a reply knowing its place in the reply's bubble. */
export function inBubbles(rows: Row[]): Row[] {
  const joins = (a: Row | undefined, b: Row) => a?.type === 'md' && entryKey(a) === entryKey(b)
  return rows.map((row, i) => {
    if (row.type !== 'md') return row
    const first = !joins(rows[i - 1], row)
    const last = !joins(rows[i + 1], row)
    const known = placed.get(row)
    if (known?.type === 'md' && known.at!.first === first && known.at!.last === last) return known
    const next: Row = { ...row, at: { first, last } }
    placed.set(row, next)
    return next
  })
}

/** Rows made from one entry alone are kept with it, so a row that did not change is the same one. */
const made = new WeakMap<ThreadEntry, Row[]>()
const once = (entry: ThreadEntry, make: () => Row[]): Row[] => {
  const known = made.get(entry)
  if (known) return known
  const rows = make()
  made.set(entry, rows)
  return rows
}

const others: Record<string, [title: Text, field: string]> = {
  browser_origin: ['Open a new site in the browser', 'origin'],
  control_ask: ['A step for you on the computer', 'reason'],
  control_note: ['You took over', ''],
  device_access: ['Use a device', 'deviceName'],
  surface_access: ['Use the terminal you opened', 'name'],
  computer_app: ['Use an app on the computer', 'appName'],
  computer_setup: ['Set up computer use', ''],
  file_access: ['Access to a file', 'path'],
  project_mcp: ['This project brings MCP servers', ''],
  project_hooks: ['This project brings hooks', ''],
  problem_report: ['Drafted a problem report', 'title'],
  memory: ['Memory', 'title'],
  market_publish: ['Publish to the Marketplace', 'name'],
  settings_change: ['Change Kettu settings', ''],
  routine_change: ['Change a routine', ''],
  mcp_change: ['Change an MCP server', ''],
  extension_change: ['Change an extension', ''],
  bot_change: ['Change a Bot', ''],
  bot_target_access: ['A Bot asks for a computer or project', ''],
  bot_dispatch: ['A Bot gave out a task', 'title'],
  bot_work_request: ["A Bot's task waits for you", 'title'],
  bot_handoff: ['Handed to a Bot', ''],
  bot_delivery: ["A Bot's changes are ready", 'title'],
  task_delivery: ['Task done', 'title'],
  gen_ui: ['Interactive card', 'title'],
  decision: ['Options to choose from', 'title'],
  ssh_access: ['Use an SSH server', ''],
  ssh_exec: ['Run a command on an SSH server', 'command'],
  ssh_alert: ['SSH security notice', ''],
  plugin_denial: ['A plugin declined a request', ''],
  plugin_approval: ['A plugin approved a request', ''],
}
/** The cards this app has no page of its own for: named, with where to answer them. */
function otherRow(entry: ThreadEntry): Row[] {
  const any = entry as unknown as Record<string, unknown>
  const known = others[entry.kind]
  const title = known ? t(known[0]) : entry.kind.replace(/_/g, ' ')
  const field = known ? known[1] : 'title'
  const named =
    field && typeof any[field] === 'string'
      ? (any[field] as string)
      : typeof any.title === 'string'
        ? any.title
        : ''
  const waiting =
    ('decision' in any && any.decision === null) ||
    ('outcome' in any && any.outcome === null) ||
    any.status === 'proposed'
  return [{ type: 'other', key: entry.id, title, note: named, waiting }]
}

/** Replies being written, as they were cut last, so a part that did not change keeps its row. */
const writing = new Map<string, { source: string; parts: Part[]; rows: Row[] }>()
function partRow(entryId: string, part: Part, i: number, streaming: boolean): Row {
  const key = `${entryId}/${i}`
  if (part.block === 'card')
    return { type: 'card', key, markdown: part.text, done: part.closed || !streaming, said: null }
  if (part.block === 'picture' && part.closed) return { type: 'picture', key, markdown: part.text }
  return {
    type: 'md',
    key,
    markdown: part.text,
    block: part.block === 'picture' ? 'code' : part.block,
    streaming,
  }
}
function replyRows(entry: Extract<ThreadEntry, { kind: 'agent' }>): Row[] {
  const before = writing.get(entry.id)
  const parts = entry.streaming ? grow(entry.markdown, before) : blocks(entry.markdown)
  const rows = parts.map((part, i): Row => {
    const row = partRow(entry.id, part, i, entry.streaming && i === parts.length - 1)
    const known = before?.rows[i]
    const same =
      known &&
      known.type === row.type &&
      'markdown' in known &&
      'markdown' in row &&
      known.markdown === row.markdown &&
      (known.type !== 'md' ||
        (known.streaming === (row as typeof known).streaming &&
          known.block === (row as typeof known).block)) &&
      (known.type !== 'card' || known.done === (row as typeof known).done)
    return same ? known : row
  })
  if (entry.streaming) {
    if (writing.size > 20) writing.clear()
    writing.set(entry.id, { source: entry.markdown, parts, rows })
  } else writing.delete(entry.id)
  return entry.attachments.length
    ? [...rows, { type: 'images', key: `${entry.id}/files`, refs: entry.attachments }]
    : rows
}

const stops: Record<string, Text> = {
  cancelled: 'Stopped',
  max_tokens: 'Stopped at the token limit',
  max_turn_requests: 'Stopped at the request limit',
  refusal: 'The model declined',
}
const artifactWords: Record<'create' | 'update' | 'restore' | 'delete', Text> = {
  create: 'Made an artifact',
  update: 'Updated an artifact',
  restore: 'Restored an artifact',
  delete: 'Deleted an artifact',
}

function gitWords(entry: Extract<ThreadEntry, { kind: 'git' }>): string {
  switch (entry.event) {
    case 'commit': {
      const n = entry.commits.length + entry.more
      const subject = entry.commits[0]?.subject ?? ''
      return n > 1
        ? t('Committed {subject} and {n} more', { subject, n: n - 1, all: n })
        : t('Committed {subject}', { subject })
    }
    case 'push':
      return t('Pushed {n|commit|commits} to {upstream}', {
        n: entry.count,
        upstream: entry.upstream,
      })
    case 'branch':
      return t('Switched to {branch}', { branch: entry.branch })
    default:
      return t('Opened a pull request')
  }
}

function single(entry: ThreadEntry): Row[] {
  const key = entry.id
  switch (entry.kind) {
    case 'user':
      if (entry.approval) return []
      return [
        {
          type: 'user',
          key,
          content: entry.content,
          label: entry.kettu
            ? 'Kettu'
            : entry.from
              ? t('From another session')
              : entry.device
                ? entry.device.name
                : undefined,
        },
      ]
    case 'agent':
      return replyRows(entry)
    case 'session_message':
      return [{ type: 'from', key, senderId: entry.senderId, content: entry.content }]
    case 'subagent':
      return [{ type: 'session', key, sessionId: entry.sessionId }]
    case 'session_started':
      return [{ type: 'session', key, sessionId: entry.sessionId, lead: t('Started') }]
    case 'notice':
      if (entry.dismissed || entry.backgroundEnded) return []
      if (entry.restarted || entry.runsOn) return [{ type: 'divider', key, text: entry.title }]
      return [
        {
          type: 'notice',
          key,
          severity: entry.severity,
          title: entry.title,
          text: entry.description,
        },
      ]
    case 'compaction':
      return [
        {
          type: 'divider',
          key,
          busy: entry.status === 'in_progress',
          text: t(
            (
              {
                in_progress: 'Compacting context',
                completed: 'Context compacted',
                failed: 'Compaction failed',
                cancelled: 'Compaction cancelled',
              } as const
            )[entry.status],
          ),
        },
      ]
    case 'takeover':
      return [{ type: 'divider', key, text: t('Another agent took over') }]
    case 'git':
      return [
        {
          type: 'divider',
          key,
          text: gitWords(entry),
        },
      ]
    case 'artifact':
      return [
        {
          type: 'artifact',
          key,
          artifactId: entry.artifactId,
          title: entry.title,
          note: [
            t(artifactWords[entry.action]),
            entry.version && t('version {n}', { n: entry.version }),
          ]
            .filter(Boolean)
            .join(' · '),
        },
      ]
    case 'plan':
    case 'thought':
    case 'tool':
    case 'turn_end':
      return []
    default:
      return otherRow(entry)
  }
}

const runs = new Map<string, Extract<Row, { type: 'work' }>>()
/** A run that has the steps it had is the same row. */
function runRow(steps: Step[], scope: string): Row {
  const key = `w-${steps[0]!.id}`
  const known = runs.get(scope + key)
  if (known && known.steps.length === steps.length && known.steps.every((s, i) => s === steps[i]))
    return known
  const row = { type: 'work' as const, key, steps }
  if (runs.size > 4000) runs.clear()
  runs.set(scope + key, row)
  return row
}

const answered = new WeakMap<Row, Row>()
/** A card with what the user said next, which is its answer or passes it by. */
function withSaid(row: Row, said: string): Row {
  if (row.type !== 'card') return row
  const known = answered.get(row)
  if (known?.type === 'card' && known.said === said) return known
  const next = { ...row, said }
  answered.set(row, next)
  return next
}

const isStep = (entry: ThreadEntry): entry is Step =>
  entry.kind === 'tool' || entry.kind === 'thought'
const asked = (entry: ToolEntry) =>
  !!entry.question || entry.planVersion !== undefined || !!entry.elicitation

/** The thread as rows: each run of steps folded into one, each reply cut into its blocks, what
 *  waits for an answer as a card of its own, and the files a turn changed once it ended. */
export function rowsOf(entries: ThreadEntry[], sending: Sending[], scope: string): Row[] {
  const rows: Row[] = []
  let run: Step[] = []
  let turn: ToolEntry[] = []
  let last = ''
  let open: number[] = []
  const flush = () => {
    if (run.length) rows.push(runRow(run, scope))
    run = []
  }
  for (const entry of entries) {
    if (isStep(entry)) {
      if (entry.kind === 'thought' && !entry.markdown.trim() && !entry.streaming) continue
      if (entry.kind === 'tool') {
        turn.push(entry)
        if (entry.permission) {
          flush()
          rows.push(...once(entry, () => [{ type: 'ask', key: entry.id, entry }]))
          continue
        }
        if (asked(entry) && entry.permissionResult) {
          flush()
          rows.push(
            ...once(entry, () => [
              { type: 'answered', key: entry.id, entry, end: entry.questionEnd },
            ]),
          )
          continue
        }
      }
      run.push(entry)
      continue
    }
    if (entry.kind === 'plan') continue
    flush()
    if (entry.kind === 'user') {
      turn = []
      if (open.length && !entry.kettu && !entry.shown && !entry.from) {
        const said = textOf(entry.content)
        for (const i of open) rows[i] = withSaid(rows[i]!, said)
        open = []
      }
    }
    if (entry.kind === 'agent') last = entry.markdown
    if (entry.kind === 'turn_end') {
      const steps = turn
      const markdown = last
      rows.push(
        ...once(entry, () => {
          const files = new Map<string, FileChange>()
          for (const change of steps.flatMap(changesOf)) {
            const had = files.get(change.path)
            files.set(
              change.path,
              had
                ? {
                    ...had,
                    added: had.added + change.added,
                    removed: had.removed + change.removed,
                    steps: [...had.steps, ...change.steps],
                  }
                : change,
            )
          }
          return [
            ...(files.size
              ? [{ type: 'changes', key: `c-${entry.id}`, files: [...files.values()] } as Row]
              : []),
            {
              type: 'end',
              key: entry.id,
              ms: entry.durationMs,
              markdown,
              stopped: stops[entry.stopReason] ? t(stops[entry.stopReason]!) : null,
            },
          ]
        }),
      )
      turn = []
      last = ''
      continue
    }
    for (const row of once(entry, () => single(entry))) {
      if (row.type === 'card') open.push(rows.length)
      rows.push(row)
    }
  }
  flush()
  for (const s of sending) rows.push({ type: 'user', key: s.id, content: s.content, sending: true })
  return rows
}

export const textOf = (content: UserContent[]) =>
  content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('\n')
export const refsOf = (content: UserContent[]) =>
  content.flatMap((c) => (c.type === 'ref' ? [c.ref] : []))
