import { navigation, openOver } from '@/app/nav'
import { showProjects } from '@/app/new/ProjectDrawer'
import { setTab, TABS, type Tab } from '@/app/place'
import { pull } from '@/app/pull'
import { showAgentPanel } from '@/app/session/AgentPanel'
import { showContext } from '@/app/session/Context'
import { handOver, setOption, useSeat } from '@/core/handover'
import { usePairing, type Pairing, type Why } from '@/core/pairing'

const hostId = 'demo-mac'
const pairings: Record<string, Pairing> = {
  connecting: { at: 'connecting' },
  waiting: { at: 'waiting', code: '482913' },
  done: { at: 'done', hostId },
}
/**
 * Opens the page a test run is to look at: `panel`, a tab, a demo session and what is over it, as in
 * `json/context`, or pairing at one of its steps, as in `pair/waiting` and `pair/void`, `search`, `new` or `new/projects`.
 */
export function look(at: string): void {
  if (at === 'panel') return pull(true)
  if (TABS.includes(at as Tab)) return setTab(at as Tab)
  const [sessionId, over] = at.split('/') as [string, string?]
  if (at === 'search') return navigation.navigate('Search')
  if (sessionId === 'new') {
    navigation.navigate('New')
    if (over === 'projects') setTimeout(showProjects, 900)
    return
  }
  if (sessionId === 'pair') {
    navigation.navigate('Pair')
    if (over) usePairing.setState(pairings[over] ?? { at: 'failed', why: over as Why }, true)
    return
  }
  openOver('Session', { hostId, sessionId })
  const agents = () =>
    showAgentPanel(() => useSeat(hostId, sessionId), {
      set: (id, value) => void setOption(hostId, sessionId, id, value),
      choose: (agentId, picks) => handOver(hostId, sessionId, { agentId, picks }),
    })
  const requests = () => navigation.navigate('Requests', { hostId, sessionId })
  if (over === 'context') setTimeout(() => showContext(hostId, sessionId, requests), 900)
  if (over === 'agents') setTimeout(agents, 900)
  if (over === 'requests') setTimeout(requests, 900)
}
