import { create } from 'zustand'
import type { ConfigOption } from '@shared/config-option'
import type { UserContent } from '@shared/thread'
import { startConfig, type Picks } from './models'
import { request } from './net/hosts'
import { listsOf, useHostLists, useSummary } from './net/lists'
import { isRunning, useView } from './net/threads'

/** Another agent picked for a session: it takes over with the next message. */
interface Handover {
  agentId: string
  picks: Picks
}
const useHandovers = create<Record<string, Handover | undefined>>(() => ({}))
const keyOf = (hostId: string, sessionId: string) => `${hostId}/${sessionId}`
export const useHandover = (hostId: string, sessionId: string) =>
  useHandovers((s) => s[keyOf(hostId, sessionId)])
export const handOver = (hostId: string, sessionId: string, to?: Handover) =>
  useHandovers.setState({ [keyOf(hostId, sessionId)]: to })

const none: ConfigOption[] = []
/** Who answers the next message here, and with which options. */
export function useSeat(hostId: string, sessionId: string) {
  const next = useHandover(hostId, sessionId)
  const view = useView(hostId, sessionId)
  const summary = useSummary(hostId, sessionId)
  const from = useHostLists(hostId).options[next?.agentId ?? '']
  return {
    hostId,
    agentId: next?.agentId ?? view?.agentId ?? summary?.agentId ?? 'claude-code',
    options: next ? (from ? startConfig(from, next.picks) : none) : (view?.config ?? none),
    running: isRunning(view),
  }
}
export function setOption(
  hostId: string,
  sessionId: string,
  optionId: string,
  value: string | boolean,
): Promise<void> {
  const next = useHandovers.getState()[keyOf(hostId, sessionId)]
  if (!next) return request(hostId, 'sessions.setConfigOption', { sessionId, optionId, value })
  handOver(hostId, sessionId, { ...next, picks: { ...next.picks, [optionId]: value } })
  return Promise.resolve()
}
/** Sends the message that changes the agent. False when none is waiting to take over. */
export async function sendOver(
  hostId: string,
  sessionId: string,
  content: UserContent[],
): Promise<boolean> {
  const next = useHandovers.getState()[keyOf(hostId, sessionId)]
  if (!next) return false
  await request(hostId, 'sessions.switchAgent', {
    sessionId,
    agentId: next.agentId,
    content,
    options: next.picks,
    unarchive: true,
  })
  handOver(hostId, sessionId)
  return true
}
/** What an agent is called on its computer. */
export const agentName = (hostId: string, agentId: string) =>
  listsOf(hostId).agents.find((a) => a.id === agentId)?.name ?? agentId
