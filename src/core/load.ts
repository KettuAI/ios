import { useEffect } from 'react'
import { create } from 'zustand'
import type { HostLoad, HostLoadWatch } from '@shared/host-load'
import { request, useHosts } from './net/hosts'

/** How busy each computer was over the last minute, as long as a page looks at it. */
const useAll = create<Record<string, HostLoad[] | undefined>>(() => ({}))
const MINUTE = 60_000
const none: HostLoad[] = []
export const putLoad = (hostId: string, load: HostLoad) =>
  useAll.setState((all) => ({
    [hostId]: [
      ...(all[hostId] ?? none).filter((l) => l.at < load.at && l.at >= load.at - MINUTE),
      load,
    ],
  }))

const watched = new Map<string, number>()
/** The reads of the last minute, the newest last. */
export function useLoads(hostId: string): HostLoad[] {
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
  const loads = useAll((s) => s[hostId])
  return (online && loads) || none
}
export const useLoad = (hostId: string): HostLoad | undefined => useLoads(hostId).at(-1)

const share = (part: number, whole: number) => Math.round((part / Math.max(1, whole)) * 100)
/** In whole percent, as the desktop writes them. */
export const loadOf = ({ cpu, memory, disk }: HostLoad) => ({
  cpu: Math.round(cpu.percent),
  memory: share(memory.used, memory.total),
  disk: disk && share(disk.total - disk.free, disk.total),
  /** The computer runs short of memory, by its own judgment. */
  short: memory.state === 'tight' || memory.state === 'critical',
  worst: memory.state === 'critical',
})
