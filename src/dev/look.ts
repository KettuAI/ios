import { navigation, openOver } from '@/app/nav'
import { setTab, TABS, type Tab } from '@/app/place'
import { pull } from '@/app/pull'
import { showAgentPanel } from '@/app/session/AgentPanel'
import { showContext } from '@/app/session/Context'
import { handOver, setOption, useSeat } from '@/core/handover'

const hostId = 'demo-mac'
/** Opens the page a test run is to look at: `panel`, a tab, or a demo session and what is over it, as in `json/context`. */
export function look(at: string): void {
  if (at === 'panel') return pull(true)
  if (TABS.includes(at as Tab)) return setTab(at as Tab)
  const [sessionId, over] = at.split('/') as [string, string?]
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
