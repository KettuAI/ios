import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  ModelRequestRaw,
  ModelRequestsOverview,
  ModelRequestsPage,
  RequestTurn,
} from '@shared/model-requests'
import { request } from './net/hosts'
import { isRunning, useView } from './net/threads'

/** Two pages in order. A turn that a page cut in its middle keeps what both have of it. */
export function joined(older: RequestTurn[], newer: RequestTurn[]): RequestTurn[] {
  const fresh = new Map(newer.map((turn) => [turn.id, turn]))
  const both = older.map((turn) => {
    const again = fresh.get(turn.id)
    if (!again) return turn
    fresh.delete(turn.id)
    const ids = new Set(again.requests.map((r) => r.id))
    return {
      ...again,
      index: again.index ?? turn.index,
      prompt: again.prompt || turn.prompt,
      startedAt: again.startedAt ?? turn.startedAt,
      requests: [...turn.requests.filter((r) => !ids.has(r.id)), ...again.requests],
    }
  })
  return [...both, ...newer.filter((turn) => fresh.has(turn.id))]
}

interface Read {
  /** Null once the computer said it cannot read this agent's record. */
  turns?: RequestTurn[] | null
  overview?: ModelRequestsOverview | null
  /** Where the turns before these start. */
  before?: string | null
  failed?: string
}
/** A session's requests to its model, from the agent's own record; the newest page is kept up to date. */
export function useRequests(hostId: string, sessionId: string) {
  const view = useView(hostId, sessionId)
  const [read, setRead] = useState<Read>({})
  const running = isRunning(view)
  const last = view?.lastRequest
  const stamp = `${view?.status}|${last?.at}|${last?.output}`
  const asked = useRef(0)

  const newest = useCallback(async () => {
    const turn = ++asked.current
    try {
      const page = await request<ModelRequestsPage | null>(hostId, 'sessions.modelRequests', {
        sessionId,
      })
      if (turn !== asked.current) return
      setRead((was) => {
        if (!page) return { ...was, turns: null, failed: undefined }
        const whole = !was.turns || page.whole
        return {
          ...was,
          turns: whole ? page.turns : joined(was.turns!, page.turns),
          before: whole ? page.before : was.before,
          failed: undefined,
        }
      })
    } catch (error) {
      if (turn === asked.current)
        setRead((was) => ({ ...was, failed: (error as Error).message ?? String(error) }))
    }
  }, [hostId, sessionId])
  // A burst of tool calls is one read, a moment after the last of them.
  useEffect(() => {
    const timer = setTimeout(() => void newest(), asked.current ? 400 : 0)
    return () => clearTimeout(timer)
  }, [newest, stamp])
  // The sums over the whole session change by the turn.
  useEffect(() => {
    request<ModelRequestsOverview | null>(hostId, 'sessions.modelRequestsOverview', {
      sessionId,
    }).then(
      (overview) => setRead((was) => ({ ...was, overview })),
      () => undefined,
    )
  }, [hostId, sessionId, running])

  const older = async () => {
    if (!read.before) return
    const page = await request<ModelRequestsPage | null>(hostId, 'sessions.modelRequests', {
      sessionId,
      before: read.before,
    })
    setRead((was) =>
      was.before === read.before
        ? {
            ...was,
            turns: joined(page?.turns ?? [], was.turns ?? []),
            before: page?.before ?? null,
          }
        : was,
    )
  }
  return { ...read, running, older, retry: newest }
}

/** What the agent wrote down for one request, as text. */
export async function rawText(hostId: string, sessionId: string, raw: string): Promise<string> {
  const { records } = await request<ModelRequestRaw>(hostId, 'sessions.modelRequestRaw', {
    sessionId,
    raw,
    full: true,
  })
  return JSON.stringify(records.length === 1 ? records[0] : records, null, 2)
}
