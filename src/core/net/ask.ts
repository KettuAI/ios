import { useEffect } from 'react'
import { create } from 'zustand'
import type { HostContract, HostEvent, HostMethod } from '@shared/agent-host'
import type { DeviceContract } from '@shared/device-host'
import type { HostAdminContract } from '@shared/remote/host-admin'
import { request, useHosts } from './hosts'

/** What a computer answers, those of its parts that run the agents and those of the app around them. */
type Contract = Pick<
  HostContract,
  Exclude<HostMethod, keyof HostAdminContract | keyof DeviceContract>
> &
  HostAdminContract &
  DeviceContract
export type Method = keyof Contract
export type Params<M extends Method> = Contract[M]['params']
/** A device is told less than the computer's own window where that is so agreed. */
export type Result<M extends Method> = Contract[M] extends { deviceResult: infer R }
  ? R
  : Contract[M]['result']

export const ask = <M extends Method>(
  hostId: string,
  method: M,
  ...params: undefined extends Params<M> ? [] : void extends Params<M> ? [] : [params: Params<M>]
) => request<Result<M>>(hostId, method, params[0])

interface Read<T> {
  data?: T
  failed?: string
}
const useReads = create<Record<string, Read<unknown>>>(() => ({}))
const keyOf = (hostId: string, method: string, params: unknown) =>
  `${hostId} ${method} ${JSON.stringify(params ?? null)}`

/** Who reads again once the computer says that something changed. */
const readers = new Set<{ hostId: string; on: readonly HostEvent['type'][]; read: () => void }>()
export function onReadEvent(hostId: string, event: HostEvent): void {
  for (const r of readers) if (r.hostId === hostId && r.on.includes(event.type)) r.read()
  for (const w of waits) if (w.hostId === hostId && w.type === event.type) w.tell(event)
}
export const putRead = <M extends Method>(
  hostId: string,
  method: M,
  params: Params<M>,
  next: (was: Result<M> | undefined) => Result<M> | undefined,
) => {
  const key = keyOf(hostId, method, params)
  const data = next(useReads.getState()[key]?.data as Result<M> | undefined)
  if (data !== undefined) useReads.setState({ [key]: { data } })
}
const latest = new Map<string, number>()
export async function read<M extends Method>(hostId: string, method: M, params: Params<M>) {
  const key = keyOf(hostId, method, params)
  const turn = (latest.get(key) ?? 0) + 1
  latest.set(key, turn)
  const put = (next: Read<unknown>) => {
    if (latest.get(key) === turn) useReads.setState({ [key]: next })
  }
  try {
    put({ data: await request(hostId, method, params) })
  } catch (error) {
    put({
      data: useReads.getState()[key]?.data,
      failed: (error as Error)?.message ?? String(error),
    })
  }
}
/** What a page shows of a computer, as last read, and read again when it opens, when the computer is back and when it says that it changed. */
export function useRead<M extends Method>(
  hostId: string | undefined,
  method: M,
  params: Params<M>,
  on: readonly HostEvent['type'][] = [],
): Read<Result<M>> & { again: () => void } {
  const online = useHosts((s) => !!hostId && s.connections[hostId]?.state === 'online')
  const key = keyOf(hostId ?? '', method, params)
  const events = on.join()
  const again = () => void (hostId && read(hostId, method, params))
  useEffect(() => {
    if (!online || !hostId) return
    void read(hostId, method, params)
    const reader = {
      hostId,
      on: events.split(',') as HostEvent['type'][],
      read: () => void read(hostId, method, params),
    }
    readers.add(reader)
    return () => void readers.delete(reader)
    // The key says all that the parameters do.
  }, [online, key, events])
  return { ...(useReads((s) => s[key]) as Read<Result<M>> | undefined), again }
}
/** What a computer was read for, gone with it. */
export const dropReads = (hostId: string) =>
  useReads.setState(
    (all) => Object.fromEntries(Object.entries(all).filter(([k]) => !k.startsWith(`${hostId} `))),
    true,
  )

/** For something a computer says once to whoever waits for it. */
const waits = new Set<{ hostId: string; type: string; tell: (event: HostEvent) => void }>()
export function onSaid<T extends HostEvent['type']>(
  hostId: string,
  type: T,
  tell: (event: Extract<HostEvent, { type: T }>) => void,
): () => void {
  const wait = { hostId, type, tell: tell as (event: HostEvent) => void }
  waits.add(wait)
  return () => void waits.delete(wait)
}
