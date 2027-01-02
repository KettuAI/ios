import { useEffect } from 'react'
import { create } from 'zustand'
import {
  toolContentItems,
  isToolContentDigest,
  type PendingPermission,
  type ThreadEntry,
  type ToolEntry,
} from '@shared/thread'
import { t } from '@/i18n'
import { shortPath } from '../tools'
import { request } from './hosts'

/** What waits in each session that waits, as the computer gives it. */
export const useAsks = create<Record<string, ThreadEntry[]>>(() => ({}))
const keyOf = (hostId: string, sessionId: string) => `${hostId}/${sessionId}`

/** Reads what a session waits for, and again whenever `mark` says something changed. */
export function useAsksOf(
  hostId: string,
  sessionId: string,
  mark: string,
): ThreadEntry[] | undefined {
  const key = keyOf(hostId, sessionId)
  useEffect(() => {
    let live = true
    request<{ entries: ThreadEntry[] }>(hostId, 'sessions.requests', { sessionId }).then(
      ({ entries }) => live && useAsks.setState({ [key]: entries }),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [hostId, sessionId, key, mark])
  return useAsks((s) => s[key])
}

export type AskKind = 'plan' | 'question' | 'form' | 'allow' | 'other'
type Waiting = ToolEntry & { permission: PendingPermission }
export const isWaiting = (entry: ThreadEntry): entry is Waiting =>
  entry.kind === 'tool' && !!entry.permission

export interface Ask {
  kind: AskKind
  text: string
  /** What to mind before saying yes. */
  warning: string | null
  /** The options that settle it from a list, for a request that is safe to answer without a closer look. */
  quick: { requestId: string; yes: string; no: string } | null
}
/** A request in one line. */
export function askOf(entry: ThreadEntry, project?: string): Ask {
  if (!isWaiting(entry))
    return { kind: 'other', text: t('It waits for you'), warning: null, quick: null }
  const ask = entry.permission
  if (ask.plan) return { kind: 'plan', text: t('A plan to go through'), warning: null, quick: null }
  const asked = ask.questions?.length ?? 0
  if (asked || entry.question) {
    const first = ask.questions?.[0]?.question ?? entry.question ?? ''
    return {
      kind: 'question',
      text: asked > 1 ? t('{n} questions', { n: asked }) : first,
      warning: null,
      quick: null,
    }
  }
  if (ask.elicitation)
    return {
      kind: 'form',
      text: t('{name} asks for details', { name: entry.elicitation?.server ?? 'MCP' }),
      warning: null,
      quick: null,
    }
  const diff = toolContentItems(entry).find((item) =>
    isToolContentDigest(item) ? item.of === 'diff' : item.type === 'diff',
  ) as { path: string } | undefined
  const path = diff?.path ?? entry.locations[0]?.path
  const text =
    entry.description ??
    (entry.toolKind === 'execute'
      ? (entry.rawInput ?? entry.title).split('\n', 1)[0]!
      : entry.toolKind === 'edit' && path
        ? t('Edit {what}', { what: shortPath(path, project) })
        : entry.title.replace(/`/g, ''))
  const risky = ask.risk ? ask.risk !== 'safe' : !!ask.risky
  const option = (kind: string) => ask.options.find((o) => o.kind === kind && !o.note)?.id
  const yes = option('allow_once')
  const no = option('reject_once')
  return {
    kind: 'allow',
    text,
    warning: ask.risk === 'destructive' ? t('may delete data') : risky ? t('risky') : null,
    quick: !risky && !ask.mustAsk && yes && no ? { requestId: ask.requestId, yes, no } : null,
  }
}

export const respond = (
  hostId: string,
  sessionId: string,
  requestId: string,
  answer: Record<string, unknown>,
) => request(hostId, 'permissions.respond', { sessionId, requestId, ...answer })
