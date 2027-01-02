import AsyncStorage from '@react-native-async-storage/async-storage'
import { AppState } from 'react-native'
import { create } from 'zustand'
import type { HostEvent } from '@shared/agent-host'
import type { HostAdminEvent } from '@shared/remote/host-admin'
import { addressText } from '@shared/remote/address'
import { deviceId } from '@shared/remote/device'
import { hello, HostLink, type Dial, type LinkRoute } from '@shared/remote/link'
import { pair, type Paired, type PairProgress } from '@shared/remote/pair'
import type { PairingPayload } from '@shared/remote/pairing'
import { BACKGROUND_PACE_MS, parseHostRenamed, type DirectAddress } from '@shared/remote/protocol'
import { dialRelay, type RelayEndpoint } from '@shared/remote/relay-device'
import { RELAY_URL, trustedRelay, type HostRelay } from '@shared/remote/relay'
import { webSocketTransport } from '@shared/remote/websocket-transport'
import { t } from '@/i18n'
import { accountId, onAccount, relayToken } from './account'
import { client, deviceName, model } from './device'
import { deviceKey, myDevice } from './identity'
import { fromBase64, toBase64 } from './keys'
import { dialTcp } from './tcp'

/** A computer this phone is paired with, as it is kept. */
export interface Host {
  id: string
  hostKey: string
  name: string
  platform: string
  version: string
  addresses: DirectAddress[]
  relay: HostRelay | null
}
export type Problem = 'signed_out' | 'host_offline' | 'wrong_account' | 'unreachable'
export interface Connection {
  state: 'connecting' | 'online' | 'offline' | 'stopped'
  via?: 'direct' | 'relay'
  reason?: string
  problem?: Problem | null
  /** When it was lost, for one that was there since the app started. */
  lost?: number
}
interface HostsState {
  ready: boolean
  hosts: Host[]
  connections: Record<string, Connection>
}
export const useHosts = create<HostsState>(() => ({ ready: false, hosts: [], connections: {} }))

const STORE = 'kettu.hosts'
const links = new Map<string, HostLink>()
/** A Mac's network name without the ending it only has there. */
export const nameOf = (host?: Pick<Host, 'name'>) =>
  host?.name.replace(/\.local$/, '') || t('Computer')
const save = () => void AsyncStorage.setItem(STORE, JSON.stringify(useHosts.getState().hosts))
const put = (host: Host) => {
  useHosts.setState(({ hosts }) => ({
    hosts: hosts.some((h) => h.id === host.id)
      ? hosts.map((h) => (h.id === host.id ? host : h))
      : [...hosts, host],
  }))
  save()
}
const setConnection = (id: string, connection: Connection) =>
  useHosts.setState(({ connections }) => ({ connections: { ...connections, [id]: connection } }))
const hostOf = (id: string) => useHosts.getState().hosts.find((h) => h.id === id)

type Listener = {
  open(hostId: string): void
  event(hostId: string, event: HostEvent): void
  /** What the app around the agents says, such as that its settings changed. */
  admin(hostId: string, event: HostAdminEvent): void
  resync(hostId: string): void
  gone(hostId: string): void
}
let listener: Listener | null = null
/** The one reader of what computers say, the state stores. */
export const listen = (next: Listener) => void (listener = next)

const RELAY_TIMEOUT_MS = 15_000
const problems = new Map<string, Problem | null>()

function relayEndpoints(relay: HostRelay): RelayEndpoint[] {
  // A relay vouched for by a pin alone cannot be checked from here, so it is left out.
  const own = (relay.owns ?? (relay.own ? [relay.own] : []))
    .filter((r) => !r.pin)
    .map((r): RelayEndpoint => ({ url: r.url, token: null, own: true }))
  const cloud = [...new Set([...relay.urls, RELAY_URL])]
    .filter((url) => trustedRelay(url, RELAY_URL))
    .map((url) => ({ url }))
  return [...own, ...cloud]
}

function relayDial(id: string, relay: HostRelay): Dial {
  return async (signal) => {
    const miss = (problem: Problem): never => {
      problems.set(id, problem)
      throw new Error(`relay: ${problem}`)
    }
    const token = await relayToken().catch(() => null)
    const endpoints = relayEndpoints(relay).filter((e) => token || e.token === null)
    if (endpoints.length === 0) return miss('signed_out')
    const result = await dialRelay({
      relays: endpoints,
      id: relay.id,
      token,
      timeoutMs: RELAY_TIMEOUT_MS,
      openSocket: (url) => new WebSocket(url) as never,
      ...(signal ? { signal } : {}),
    })
    if (result.kind === 'joined') {
      problems.set(id, null)
      return webSocketTransport(result.socket, true)
    }
    if (result.kind === 'aborted') throw new DOMException('The request was aborted', 'AbortError')
    return miss(
      result.kind === 'offline'
        ? 'host_offline'
        : result.kind === 'forbidden'
          ? 'wrong_account'
          : 'unreachable',
    )
  }
}

function routesOf(host: Pick<Host, 'id' | 'addresses' | 'relay'>): LinkRoute[] {
  const direct = host.addresses.map((address): LinkRoute => {
    const at = addressText(address)
    return { key: `direct:${at}`, relay: false, dial: dialTcp(address.host, address.port) }
  })
  const { relay } = host
  return relay
    ? [...direct, { key: 'relay', relay: true, dial: relayDial(host.id, relay) }]
    : direct
}

/** Tries every route at once and keeps the first that answers. */
function firstOf(routes: LinkRoute[]): Dial {
  return (signal) => {
    if (routes.length === 0) return Promise.reject(new Error('The code names no address'))
    return new Promise((resolve, reject) => {
      let left = routes.length
      let won = false
      for (const route of routes) {
        route.dial(signal).then(
          (transport) => {
            if (won) return transport.close()
            won = true
            resolve(transport)
          },
          (error) => {
            if (--left === 0 && !won) reject(error)
          },
        )
      }
    })
  }
}

const inFront = () => AppState.currentState !== 'background'

async function connect(host: Host, paired?: Paired): Promise<void> {
  links.get(host.id)?.stop()
  const key = await deviceKey()
  const { id } = host
  setConnection(id, { state: 'connecting' })
  const link = new HostLink({
    dial: () => Promise.reject(new Error('No route')),
    routes: () => routesOf(hostOf(id) ?? host),
    hostKey: fromBase64(host.hostKey),
    key,
    hello: hello(client, undefined, accountId()),
    visible: inFront,
    onRoute: (route) => {
      if (route && link.state.kind === 'connected')
        setConnection(id, { state: 'online', via: route.relay ? 'relay' : 'direct' })
    },
    ...(paired ? { adopt: paired } : {}),
  })
  links.set(id, link)
  let open = false
  let lost = 0
  const current = () => links.get(id) === link
  link.onState((state) => {
    if (!current()) return
    switch (state.kind) {
      case 'connecting':
        return setConnection(id, { state: 'connecting' })
      case 'connected': {
        const { welcome } = state
        const known = hostOf(id) ?? host
        put({
          ...known,
          name: welcome.host.name,
          platform: welcome.host.platform,
          version: welcome.host.version,
          addresses: welcome.addresses.length ? welcome.addresses : known.addresses,
          relay: welcome.relay ?? known.relay,
        })
        const was = useHosts.getState().connections[id]
        setConnection(id, { state: 'online', via: was?.via })
        // A session that was resumed goes on where it was; a new one is read again.
        if (!open) listener?.open(id)
        open = true
        lost = 0
        return
      }
      case 'reconnecting':
        if (state.kept) return setConnection(id, { state: 'connecting' })
        if (open) lost = Date.now()
        open = false
        return setConnection(id, {
          state: 'offline',
          problem: problems.get(id) ?? null,
          ...(lost ? { lost } : {}),
        })
      case 'stopped':
        open = false
        setConnection(id, { state: 'stopped', reason: state.reason })
        if (state.reason === 'removed') forget(id)
    }
  })
  link.onHostEvent((event) => current() && listener?.event(id, event as HostEvent))
  link.onAdminEvent((event) => current() && listener?.admin(id, event))
  link.onMessage((message) => {
    if (!current()) return
    if (message.type === 'resync') listener?.resync(id)
    const name = parseHostRenamed(message)
    const known = hostOf(id)
    if (name && known) put({ ...known, name })
  })
  link.setPace(inFront() ? 0 : BACKGROUND_PACE_MS)
  link.start()
}

/** What answers in place of a computer that is not there, such as the one of the demo. */
export const standIns = new Map<string, (method: string, params: any) => Promise<unknown>>()

export function request<T = any>(hostId: string, method: string, params?: unknown): Promise<T> {
  const standIn = standIns.get(hostId)
  if (standIn) return standIn(method, params) as Promise<T>
  const link = links.get(hostId)
  if (!link) return Promise.reject(new Error(t('This computer is not connected')))
  return link.request(method, params) as Promise<T>
}

export const wake = (id?: string) => {
  for (const [key, link] of links) if (!id || key === id) link.wake()
}

/** Takes a computer off this phone, and this phone off the computer when that is there to hear it. */
export async function unpair(id: string): Promise<void> {
  if (links.has(id) && useHosts.getState().connections[id]?.state === 'online')
    await request(id, 'remote.removeDevice', { id: await myDevice() }).catch(() => undefined)
  forget(id)
}
export function forget(id: string): void {
  links.get(id)?.stop()
  links.delete(id)
  useHosts.setState(({ hosts, connections }) => {
    const { [id]: _, ...rest } = connections
    return { hosts: hosts.filter((h) => h.id !== id), connections: rest }
  })
  save()
  listener?.gone(id)
}

/** `restore` brings back what was kept of a computer, before the first page is drawn. */
export async function startHosts(restore: (hostId: string) => Promise<void>): Promise<void> {
  const text = await AsyncStorage.getItem(STORE).catch(() => null)
  const hosts = text ? (JSON.parse(text) as Host[]) : []
  await Promise.all(hosts.map((host) => restore(host.id).catch(() => undefined)))
  useHosts.setState({ hosts, ready: true })
  for (const host of hosts) void connect(host)
  AppState.addEventListener('change', (state) => {
    if (state === 'inactive') return
    for (const link of links.values()) link.setPace(state === 'active' ? 0 : BACKGROUND_PACE_MS)
    if (state === 'active') wake()
  })
  onAccount(() => {
    for (const host of useHosts.getState().hosts) void connect(host)
  })
}

/** Pairs by a code's payload; the owner confirms on the computer, by the six digits `progress` gives. */
export async function pairWith(
  payload: PairingPayload,
  progress: (state: PairProgress | { state: 'failed'; reason: Problem }) => void,
  signal: AbortSignal,
): Promise<string | null> {
  const key = await deviceKey()
  const id = await deviceId(payload.hostKey)
  problems.delete(id)
  const relay = (payload.relay as HostRelay | undefined) ?? null
  const host: Host = {
    id,
    hostKey: toBase64(payload.hostKey),
    name: '',
    platform: '',
    version: '',
    addresses: payload.addresses,
    relay,
  }
  const paired = await pair(
    {
      dial: firstOf(routesOf(host)),
      payload,
      key,
      client,
      device: { name: deviceName, model },
      account: accountId(),
      signal,
    },
    (next) => {
      // The relay said more than that no route answered.
      const problem =
        next.state === 'failed' && next.reason === 'unreachable' ? problems.get(id) : null
      progress(problem ? { state: 'failed', reason: problem } : next)
    },
  )
  if (!paired) return null
  put({
    ...host,
    name: paired.welcome.host.name,
    platform: paired.welcome.host.platform,
    version: paired.welcome.host.version,
  })
  await connect(hostOf(id)!, paired)
  return id
}
