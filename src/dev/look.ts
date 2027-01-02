import { showChats } from '@/app/bot/Chats'
import { pickLevel } from '@/app/bot/parts'
import { addPlaces } from '@/app/bot/Places'
import { navigation, openOver, openSession } from '@/app/nav'
import { showComputers } from '@/app/computer/ComputerDrawer'
import { showSignIn } from '@/app/computer/SignIn'
import { showProjects } from '@/app/new/ProjectDrawer'
import { setTab, TABS, type Tab } from '@/app/place'
import { pull } from '@/app/pull'
import { showAgentPanel } from '@/app/session/AgentPanel'
import { showContext } from '@/app/session/Context'
import { handOver, setOption, useSeat } from '@/core/handover'
import { useHosts } from '@/core/net/hosts'
import { useLists } from '@/core/net/lists'
import { usePairing, type Pairing, type Why } from '@/core/pairing'

/** The demo's computer, or the first that is paired where the app is looked at without the demo. */
let hostId = 'demo-mac'
let botId = 'dev'
const pairings: Record<string, Pairing> = {
  connecting: { at: 'connecting' },
  waiting: { at: 'waiting', code: '482913' },
  done: { at: 'done', hostId },
}
const go = navigation.navigate
const pages = (): Record<string, () => void> => {
  const of = { hostId, agentId: useLists.getState()[hostId]?.agents[0]?.id ?? 'claude-code' }
  const dev = { hostId, botId }
  return {
    choose: () => (setTab('computers'), setTimeout(showComputers, 900)),
    login: () => (setTab('computers'), setTimeout(() => showSignIn(hostId, 'antigravity'), 900)),
    load: () => go('Load', of),
    agents: () => go('Agents', of),
    agent: () => go('Agent', of),
    limit: () => go('AtLimit', of),
    memory: () => go('Memory', of),
    entry: () => go('Entry', { hostId, scope: { layer: 'global' }, name: 'All projects' }),
    permissions: () => go('Permissions', of),
    allowed: () => go('Allowed', { hostId, of: 'apps' }),
    settings: () => go('ComputerSettings', of),
    devices: () => go('Devices', of),
    storage: () => go('Storage', of),
    bot: () => go('Bot', dev),
    'bot-chats': () => (
      openSession(hostId, 'chat-dev'),
      setTimeout(() => showChats(hostId, 'dev', 'chat-dev'), 1200)
    ),
    'bot-new': () => go('BotChat', { hostId, botId: 'scout', chatId: 'main' }),
    'bot-places': () => (
      go('Bot', dev),
      setTimeout(() => addPlaces(hostId, 'Dev', [], () => undefined), 1200)
    ),
    'bot-level': () => (
      go('Bot', dev),
      setTimeout(
        () =>
          pickLevel(
            {
              kind: 'project',
              hostId: null,
              path: '/work/habit-tracker',
              name: 'habit-tracker',
              level: 'write',
            },
            () => undefined,
          ),
        1200,
      )
    ),
    'bot-memory': () => go('BotMemory', dev),
    'bot-files': () => go('BotFiles', dev),
    'bot-work': () => go('BotWork', dev),
    'bot-hooks': () => go('BotHooks', dev),
    'new-bot': () => go('NewBot'),
  }
}
/**
 * Opens the page a test run is to look at: `panel`, a tab, a demo session and what is over it, as in
 * `json/context`, or pairing at one of its steps, as in `pair/waiting` and `pair/void`, `search`, `new` or `new/projects`.
 */
export function look(at: string): void {
  hostId = useHosts.getState().hosts[0]?.id ?? hostId
  botId = useLists.getState()[hostId]?.bots[0]?.id ?? botId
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
  const page = pages()[sessionId]
  if (page) return page()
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
