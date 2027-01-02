import { useEffect } from 'react'
import { create } from 'zustand'
import {
  CONTEXT_REFRESH_MS,
  contextKey,
  type ContextBreakdown,
  type ContextEstimates,
  type ContextReport,
} from '@shared/context'
import type { SessionUsage, SessionView } from '@shared/thread'
import { t, type Text } from '@/i18n'
import { request } from './net/hosts'

/** One thing that fills the context. */
export interface Part {
  name: string
  tokens: number
  /** Its place among the seven colors, or the striped room kept for making the context smaller. */
  color: number | 'kept'
  /** What it is made of, where the agent lists it. */
  items?: { name: string; tokens: string }[]
}
// The order they are shown in. The first four have a color of their own, all others a gray.
const known: [RegExp, Text][] = [
  [/^messages$/i, 'Messages'],
  [/^memory files$/i, 'Memory files'],
  [/^system tools$/i, 'System tools'],
  [/^mcp tools$/i, 'MCP tools'],
  [/^system prompt$/i, 'System prompt'],
  [/^skills$/i, 'Skills'],
  [/^mcp server instructions$/i, 'MCP server instructions'],
  [/^custom agents$/i, 'Custom agents'],
]
const KEPT = /^autocompact buffer$/i
const FREE = /^free space$/i
const rankOf = (name: string) => {
  const at = known.findIndex(([pattern]) => pattern.test(name))
  return at < 0 ? known.length : at
}
export const partName = (name: string) => {
  const word = known[rankOf(name)]?.[1]
  return word ? t(word) : name
}
/** What fills the context in the order and colors every part of Kettu shows it in. */
export function partsOf({ categories, lists }: ContextBreakdown): Part[] {
  let grays = 0
  const itemsOf = (name: string) =>
    lists
      .find((l) => l.name.toLowerCase() === name.toLowerCase())
      ?.items.map(({ name: item, detail, tokens }) => ({
        // A skill's detail is the agent's own key for where it came from.
        name: detail && !/^(skills|memory files)$/i.test(name) ? `${item} · ${detail}` : item,
        tokens,
      }))
  const parts = categories
    .filter((c) => c.tokens > 0 && !FREE.test(c.name) && !KEPT.test(c.name))
    .map((c, i) => ({ c, i, rank: rankOf(c.name) }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map(({ c, rank }): Part => ({
      name: partName(c.name),
      tokens: c.tokens,
      color: rank < 4 ? rank : Math.min(4 + grays++, 6),
      items: itemsOf(c.name),
    }))
  const kept = categories.find((c) => KEPT.test(c.name) && c.tokens > 0)
  if (kept) parts.push({ name: t('Autocompact buffer'), tokens: kept.tokens, color: 'kept' })
  return parts
}
/** How full the context is. What the parts add up to goes before the count of the last request. */
export function fillOf(usage: Pick<SessionUsage, 'used' | 'size'>, parts?: Part[]) {
  const sum = (kept: boolean) =>
    (parts ?? []).reduce((n, p) => n + ((p.color === 'kept') === kept ? p.tokens : 0), 0)
  const used = parts?.length ? sum(false) : Math.max(0, usage.used)
  const size = Math.max(0, usage.size)
  return {
    used,
    size,
    percent: size ? Math.round((used / size) * 100) : 0,
    left: size - used - sum(true),
  }
}
export const shareOf = (tokens: number, size: number) => {
  const percent = size ? (tokens / size) * 100 : 0
  return percent > 0 && percent < 1 ? '<1%' : `${Math.round(percent)}%`
}
/** A count as an agent wrote it, such as "1.2k". */
export function countOf(text: string): number | null {
  const [, figure, unit] = /^~?\s*([\d.,]+)\s*([km])?/i.exec(text.trim()) ?? []
  const n = Number(figure?.replace(/,/g, ''))
  if (!figure || Number.isNaN(n)) return null
  return n * (unit ? (unit.toLowerCase() === 'k' ? 1e3 : 1e6) : 1)
}

// ---- reading it. Newer computers send it along with the session; others are asked.
const useReports = create<Record<string, ContextReport | undefined>>(() => ({}))
const readAt = new Map<string, number>()
function readContext(hostId: string, sessionId: string, key: string): void {
  const id = `${hostId}/${sessionId}`
  const was = useReports.getState()[id]
  if (was?.loading) return
  readAt.set(id, Date.now())
  const put = (report: ContextReport) => useReports.setState({ [id]: report })
  const before = { key: '', breakdown: null, error: null, ...was }
  put({ ...before, loading: true })
  request<ContextBreakdown | null>(hostId, 'sessions.context', { sessionId }).then(
    (breakdown) => put({ key, breakdown, loading: false, error: null }),
    (error: Error) => put({ ...before, key, loading: false, error: error.message }),
  )
}
const newer = (sent?: ContextReport, read?: ContextReport) =>
  read && (read.breakdown?.observedAt ?? 0) >= (sent?.breakdown?.observedAt ?? 0) ? read : sent
/** What fills the session's context, read again when it has changed. */
export function useReport(
  hostId: string,
  view: SessionView | undefined,
  can: { reports: boolean; live: boolean },
): ContextReport | undefined {
  const sessionId = view?.id ?? ''
  const id = `${hostId}/${sessionId}`
  const read = useReports((s) => s[id])
  const sent = view?.context
  const usage = view?.usage
  const key = usage && !usage.pending ? contextKey(usage) : null
  const fed = !!sent?.breakdown && view?.status !== 'closed'
  // Between turns any agent can be asked; during one only some.
  const may = can.reports && !fed && (can.live || view?.status === 'ready')
  useEffect(() => {
    if (!may || key === null) return
    const wait = (readAt.get(id) ?? 0) + CONTEXT_REFRESH_MS - Date.now()
    const timer = setTimeout(() => readContext(hostId, sessionId, key), Math.max(0, wait))
    return () => clearTimeout(timer)
  }, [hostId, sessionId, id, key, may])
  return fed ? sent : newer(sent, read)
}
/** The size of what an agent could load, for one that does not say what it did. */
export const estimatesOf = (hostId: string, sessionId: string) =>
  request<ContextEstimates | null>(hostId, 'sessions.contextEstimates', { sessionId })
