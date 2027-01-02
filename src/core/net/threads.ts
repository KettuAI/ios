import { create } from 'zustand'
import type { SessionView } from '@shared/thread'
import {
  applyPatches,
  hasToolDigest,
  prependEntries,
  sameEpoch,
  threadFromSnapshot,
  type OlderPage,
  type PatchBatch,
  type PlanEntry,
  type SessionSnapshot,
  type ThreadEntry,
  type ThreadState,
  type UserContent,
} from '@shared/thread'
import { request, useHosts } from './hosts'

/** A message on its way, shown until the thread has it. */
export interface Sending {
  id: string
  content: UserContent[]
  known: number
}
export interface Replica {
  state: ThreadState | null
  seq: number
  epoch?: string
  older: number | null
  loadingOlder: boolean
  plan: PlanEntry | null
  error: string | null
  sending: Sending[]
  clock: number
}
const none: Replica = {
  state: null,
  seq: 0,
  older: null,
  loadingOlder: false,
  plan: null,
  error: null,
  sending: [],
  clock: 0,
}
export const useThreads = create<Record<string, Replica>>(() => ({}))
const keyOf = (hostId: string, sessionId: string) => `${hostId}/${sessionId}`
export const useReplica = (hostId: string, sessionId: string) =>
  useThreads((s) => s[keyOf(hostId, sessionId)] ?? none)
export const useView = (hostId: string, sessionId: string): SessionView | undefined =>
  useThreads((s) => s[keyOf(hostId, sessionId)]?.state?.session)
const get = (key: string) => useThreads.getState()[key]
const set = (key: string, next: Partial<Replica>) =>
  useThreads.setState((all) => ({ [key]: { ...(all[key] ?? none), ...next } }))

const watched = new Map<string, { hostId: string; sessionId: string; count: number }>()
const queued = new Map<string, PatchBatch[]>()
const fetching = new Set<string>()
let timer: ReturnType<typeof setTimeout> | null = null
/** How often what came is drawn: 25 times a second reads as writing and leaves the frames alone. */
const PACE_MS = 40
const users = (state: ThreadState | null) =>
  state ? state.order.reduce((n, id) => n + (state.byId[id]?.kind === 'user' ? 1 : 0), 0) : 0
const settle = (replica: Replica, state: ThreadState) =>
  replica.sending.length ? replica.sending.filter((s) => users(state) <= s.known) : replica.sending

async function snapshot(key: string): Promise<void> {
  const target = watched.get(key)
  if (!target || fetching.has(key)) return
  fetching.add(key)
  const { hostId, sessionId } = target
  try {
    await request(hostId, 'sessions.watch', { sessionId })
    const was = get(key)
    const got = await request<SessionSnapshot>(hostId, 'sessions.open', { sessionId })
    let state = threadFromSnapshot(got)
    let older = got.older
    // Pages read before stay, when the new snapshot still reaches them.
    const first = got.entries[0]?.id
    if (was?.state && first && older !== null) {
      const at = was.state.order.indexOf(first)
      if (at > 0) {
        state = prependEntries(
          state,
          was.state.order.slice(0, at).map((id) => was.state!.byId[id]!),
        )
        older = was.older
      }
    }
    set(key, {
      state,
      older,
      seq: got.seq,
      epoch: got.epoch,
      plan: got.plan,
      error: null,
      sending: was ? settle(was, state) : [],
      clock: got.hostNow ? got.hostNow - Date.now() : 0,
    })
  } catch (error) {
    set(key, { error: (error as Error).message ?? String(error) })
  } finally {
    fetching.delete(key)
    flush(key)
  }
}

function flush(key: string) {
  const batches = queued.get(key)
  const replica = get(key)
  if (!batches || !replica?.state || fetching.has(key)) return
  queued.delete(key)
  let { state, seq, older, plan } = replica
  for (const batch of batches.sort((a, b) => a.seq - b.seq)) {
    const same = sameEpoch(batch, replica)
    if (same && batch.seq <= seq) continue
    if (!same || (batch.from ?? batch.seq) !== seq + 1) return void snapshot(key)
    state = applyPatches(state!, batch.patches, { partial: older !== null })
    if (batch.patches.some((p) => p.op === 'thread.reset')) older = null
    seq = batch.seq
  }
  if (state === replica.state && seq === replica.seq) return
  const last = state!.order.findLast((id) => state!.byId[id]?.kind === 'plan')
  if (last) plan = state!.byId[last] as PlanEntry
  set(key, { state, seq, older, plan, sending: settle(replica, state!) })
}

export function onPatches(hostId: string, batch: PatchBatch): void {
  const key = keyOf(hostId, batch.sessionId)
  if (!watched.has(key)) return
  const held = queued.get(key)
  if (held) held.push(batch)
  else queued.set(key, [batch])
  timer ??= setTimeout(() => {
    timer = null
    for (const k of [...queued.keys()]) flush(k)
  }, PACE_MS)
}

/** Follows a session while a page shows it. */
export function watchThread(hostId: string, sessionId: string): () => void {
  const key = keyOf(hostId, sessionId)
  const held = watched.get(key)
  if (held) held.count++
  else {
    watched.set(key, { hostId, sessionId, count: 1 })
    void snapshot(key)
  }
  return () => {
    const now = watched.get(key)
    if (!now || --now.count > 0) return
    watched.delete(key)
    queued.delete(key)
    void request(hostId, 'sessions.unwatch', { sessionId }).catch(() => undefined)
    // The last few threads stay to open at once; what changed since comes with the next snapshot.
    const idle = Object.keys(useThreads.getState()).filter((k) => !watched.has(k))
    if (idle.length > 6) {
      const { [idle[0]!]: _, ...rest } = useThreads.getState()
      useThreads.setState(rest, true)
    }
  }
}
export function rereadThreads(hostId: string): void {
  for (const [key, target] of watched) if (target.hostId === hostId) void snapshot(key)
}
export const retryThread = (hostId: string, sessionId: string) => {
  set(keyOf(hostId, sessionId), { error: null })
  void snapshot(keyOf(hostId, sessionId))
}

export async function loadOlder(hostId: string, sessionId: string): Promise<void> {
  const key = keyOf(hostId, sessionId)
  const replica = get(key)
  if (!replica?.state || replica.older === null || replica.loadingOlder) return
  set(key, { loadingOlder: true })
  try {
    const page = await request<OlderPage>(hostId, 'sessions.page', {
      sessionId,
      before: replica.older,
    })
    const now = get(key)
    if (now?.state) set(key, { state: prependEntries(now.state, page.entries), older: page.older })
  } catch {
    // The next pull at the top tries again.
  } finally {
    set(key, { loadingOlder: false })
  }
}

/** Reads a step whose output the page left out. */
export async function readWhole(
  hostId: string,
  sessionId: string,
  entry: ThreadEntry,
): Promise<void> {
  if (!hasToolDigest(entry)) return
  const key = keyOf(hostId, sessionId)
  const whole = await request<ThreadEntry>(hostId, 'sessions.entry', {
    sessionId,
    entryId: entry.id,
  })
  const now = get(key)
  if (now?.state?.byId[entry.id])
    set(key, { state: { ...now.state, byId: { ...now.state.byId, [entry.id]: whole } } })
}

const running = (view?: SessionView) =>
  view?.status === 'running' ||
  view?.status === 'awaiting_permission' ||
  view?.status === 'starting'
export const isRunning = running

const newRequest = () =>
  `mobile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
/** A message from elsewhere than the session's own page: it goes at once, or after the turn that runs. */
export const queueMessage = (hostId: string, sessionId: string, content: UserContent[]) =>
  request(hostId, 'sessions.queue', { sessionId, content, requestId: newRequest() })

export async function sendMessage(
  hostId: string,
  sessionId: string,
  content: UserContent[],
): Promise<void> {
  const key = keyOf(hostId, sessionId)
  const replica = get(key)
  const requestId = newRequest()
  if (running(replica?.state?.session))
    return request(hostId, 'sessions.queue', { sessionId, content, requestId })
  const mine: Sending = {
    id: requestId,
    content,
    known: users(replica?.state ?? null) + (replica?.sending.length ?? 0),
  }
  set(key, { sending: [...(replica?.sending ?? []), mine] })
  try {
    await request(hostId, 'sessions.prompt', { sessionId, content, requestId, unarchive: true })
  } catch (error) {
    set(key, { sending: (get(key)?.sending ?? []).filter((s) => s.id !== requestId) })
    throw error
  }
}

export const online = (hostId: string) =>
  useHosts.getState().connections[hostId]?.state === 'online'
