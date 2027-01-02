import type { AgentId } from '@shared/agents'
import type { BotChat, BotView } from '@shared/bots'
import type { MemoryEntry, MemoryScope } from '@shared/memory'
import { createNavigationContainerRef, type NavigationState } from '@react-navigation/native'
import { mainChat } from '@/core/bots'

/** The computer a page is about. */
type At = { hostId: string }
type OfBot = At & { botId: string }
/** Every page that lies over the three at the root. `still` opens one without the slide, from the panel. */
export type Pages = {
  Root: undefined
  Session: { hostId: string; sessionId: string; still?: boolean }
  Requests: { hostId: string; sessionId: string }
  Search: undefined
  /** Where the session is to work, when that is known, and what it is to start with. */
  New: { hostId?: string; project?: string | null; text?: string } | undefined
  Pair: { link?: string } | undefined
  Load: At
  Agents: At
  Agent: At & { agentId: AgentId }
  AtLimit: At & { agentId: AgentId }
  Memory: At
  /** All entries of one project, or those for every project. */
  Layer: At & { scope: MemoryScope; name: string }
  /** One entry; without one, a new one. */
  Entry: At & { scope: MemoryScope; name: string; entry?: MemoryEntry }
  Permissions: At
  Allowed: At & { of: 'apps' | 'devices' | 'pages' }
  ComputerSettings: At
  Devices: At
  Storage: At
  /** A chat of a Bot that has not begun, so there is no session yet. */
  BotChat: OfBot & { chatId: string; still?: boolean }
  Bot: OfBot
  BotMemory: OfBot
  BotFiles: OfBot
  BotWork: OfBot
  BotHooks: OfBot
  NewBot: { hostId?: string } | undefined
  /** Everything that was made, on the computers that are shown. */
  Artifacts: undefined
  DeletedArtifacts: undefined
  /** One of them, the newest version without one. */
  Artifact: At & { id: string; version?: number }
  Check: undefined
}
export type PageName = keyof Pages
export const navigation = createNavigationContainerRef<Pages>()

/** From the panel a page lies right over the root, whatever was open before. */
export function openOver<P extends 'Session' | 'BotChat'>(page: P, params: Pages[P]): void {
  navigation.reset({
    index: 1,
    routes: [{ name: 'Root' }, { name: page, params: { ...params, still: true } }],
  } as unknown as NavigationState)
}
export const openSession = (hostId: string, sessionId: string) =>
  navigation.navigate('Session', { hostId, sessionId })
/** A Bot is its chat: the session that is, or the page where one begins. */
export function openBot(
  hostId: string,
  bot: BotView,
  {
    chat = mainChat(bot),
    over,
  }: { chat?: BotChat | { id: string; sessionId: null }; over?: boolean } = {},
): void {
  const session = chat ? chat.sessionId : bot.mainSessionId
  if (session) {
    if (over) openOver('Session', { hostId, sessionId: session })
    else openSession(hostId, session)
    return
  }
  const at = { hostId, botId: bot.id, chatId: chat?.id ?? 'main' }
  if (over) openOver('BotChat', at)
  else navigation.navigate('BotChat', at)
}
/** Where the side panel can be pulled out from: the root, and the pages it leads to. */
export const reaches = (page: PageName | undefined) =>
  page === 'Root' || page === 'Session' || page === 'BotChat'
