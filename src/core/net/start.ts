import './polyfills'
import './native'
import { loadAccount } from './account'
import { putSettings } from '../computer'
import { dropReads, onReadEvent } from './ask'
import { listen, startHosts } from './hosts'
import { dropLists, onListEvent, readLists, restoreLists } from './lists'
import { onPatches, rereadThreads } from './threads'

const reread = (hostId: string) => {
  void readLists(hostId)
  rereadThreads(hostId)
}

let started = false
export async function start(): Promise<void> {
  if (started) return
  started = true
  listen({
    open: reread,
    resync: reread,
    gone: (hostId) => {
      dropLists(hostId)
      dropReads(hostId)
    },
    event: (hostId, event) => {
      if (event.type === 'session.patches') return onPatches(hostId, event.batch)
      onListEvent(hostId, event)
      onReadEvent(hostId, event)
    },
    admin: (hostId, event) => {
      if (event.type === 'settings.changed') putSettings(hostId, event.settings)
    },
  })
  await loadAccount()
  await startHosts(restoreLists)
}
