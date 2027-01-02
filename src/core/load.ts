import { useEffect } from 'react'
import { create } from 'zustand'
import type { HostLoad, HostLoadWatch } from '@shared/host-load'
import { request, useHosts } from './net/hosts'

/** How busy each computer is, as long as a page looks at it. */
const useLoads = create<Record<string, HostLoad | undefined>>(() => ({}))
export const putLoad = (hostId: string, load: HostLoad) => useLoads.setState({ [hostId]: load })

const watched = new Map<string, number>()
export function useLoad(hostId: string): HostLoad | undefined {
  const online = useHosts((s) => s.connections[hostId]?.state === 'online')
  useEffect(() => {
    if (!online) return
    const others = watched.get(hostId) ?? 0
    watched.set(hostId, others + 1)
    if (!others)
      request<HostLoadWatch>(hostId, 'host.load.watch').then(
        ({ load }) => putLoad(hostId, load),
        // An older computer does not say.
        () => undefined,
      )
    return () => {
      const left = (watched.get(hostId) ?? 1) - 1
      watched.set(hostId, left)
      if (!left) void request(hostId, 'host.load.unwatch').catch(() => undefined)
    }
  }, [hostId, online])
  const load = useLoads((s) => s[hostId])
  return online ? load : undefined
}
/** In whole percent, as the desktop writes them. */
export const loadOf = ({ cpu, memory }: HostLoad) => ({
  cpu: Math.round(cpu.percent),
  memory: Math.round((memory.used / Math.max(1, memory.total)) * 100),
  /** The computer runs short of memory, by its own judgment. */
  short: memory.state === 'tight' || memory.state === 'critical',
  worst: memory.state === 'critical',
})
