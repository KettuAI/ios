import './polyfills'
import './native'
import { loadAccount } from './account'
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
    gone: dropLists,
    event: (hostId, event) =>
      event.type === 'session.patches'
        ? onPatches(hostId, event.batch)
        : onListEvent(hostId, event),
  })
  await loadAccount()
  await startHosts(restoreLists)
}
