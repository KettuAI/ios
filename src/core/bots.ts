import {
  activeBotGrants,
  botChats,
  isBotPlaceGrant,
  type BotChat,
  type BotGrant,
  type BotGrantLevel,
  type BotRequest,
  type BotView,
} from '@shared/bots'
import { t, type Text } from '@/i18n'
import { startConfig, type Picks } from './models'
import type { Lists } from './net/lists'

/** The Bot and its chat a session is, for one that is a Bot's own. */
export function chatOf(
  bots: BotView[],
  sessionId: string,
): { bot: BotView; chat?: BotChat } | undefined {
  for (const bot of bots) {
    const chat = botChats(bot).find((c) => c.sessionId === sessionId)
    if (chat || bot.mainSessionId === sessionId) return { bot, chat }
  }
  return undefined
}

/** The chats that are open, the main one first. */
export const openChats = (bot: BotView): BotChat[] => {
  const all = botChats(bot).filter((c) => !c.archived)
  const main = all.find((c) => c.sessionId === bot.mainSessionId) ?? all[0]
  return main ? [main, ...all.filter((c) => c !== main)] : all
}
export const mainChat = (bot: BotView): BotChat | undefined => openChats(bot)[0]
export const isMain = (bot: BotView, chat: BotChat) => chat.id === mainChat(bot)?.id
export const chatTitle = (bot: BotView, chat: BotChat): string =>
  isMain(bot, chat) ? t('Main chat') : chat.title || chat.channel?.chatTitle || t('New chat')

/** The agent a chat of this Bot starts with and its options, as they would be with what is picked here. */
export function seatOf(lists: Lists, bot: BotView, agentId: string, picks: Picks) {
  const known = lists.options[agentId]
  if (!known) return []
  const own: Picks = {}
  if (agentId === bot.agentId)
    for (const o of known.config) {
      if (o.category === 'model' && o.type !== 'boolean' && bot.model) own[o.id] = bot.model
    }
  const config = startConfig(known, { ...own, ...picks })
  const level = config.find((o) => o.category === 'thought_level')
  return level && bot.effort && agentId === bot.agentId && !(level.id in picks)
    ? startConfig(known, { ...own, [level.id]: bot.effort, ...picks })
    : config
}

// ---- what it may touch
export type PlaceGrant = Extract<BotGrant, { kind: 'project' | 'folder' | 'computer' }>
export const placesOf = (bot: BotView): PlaceGrant[] =>
  activeBotGrants(bot).filter((g): g is PlaceGrant => isBotPlaceGrant(g))
export const serversOf = (bot: BotView) =>
  activeBotGrants(bot).filter((g): g is Extract<BotGrant, { kind: 'ssh' }> => g.kind === 'ssh')
export const samePlace = (a: BotGrant, b: BotGrant): boolean =>
  a.kind === 'ssh'
    ? b.kind === 'ssh' && a.serverId === b.serverId
    : a.kind === 'mcp_tool'
      ? b.kind === 'mcp_tool' && a.server === b.server && a.tool === b.tool
      : a.kind === b.kind &&
        a.hostId === b.hostId &&
        (a.kind === 'computer' || ('path' in b && a.path === b.path))
export const levels: Record<BotGrantLevel, { name: Text; note: Text }> = {
  read: { name: 'Read only', note: 'Reads and looks things up, changes nothing' },
  write: { name: 'Read and write', note: 'Changes files, asks before it runs commands' },
  commands: { name: 'Write and run', note: 'Changes files and runs commands without asking' },
  full: { name: 'Full access', note: 'Never asks, also outside of this folder' },
}

// ---- its work
const ongoing = new Set(['received', 'queued', 'waiting_host', 'running', 'waiting_user', 'paused'])
export const isOngoing = (work: BotRequest) => ongoing.has(work.status)
export const notDone = (work: BotRequest) =>
  ['failed', 'approval_timeout', 'expired', 'cancelled'].includes(work.status)
/** What a Bot has on its hands, what waits for the user first. */
export const onHand = ({ work }: Lists, botId: string): BotRequest[] =>
  work
    .filter((w) => w.botId === botId && !w.archivedAt && !w.supersededBy && isOngoing(w))
    .sort(
      (a, b) =>
        Number(b.status === 'waiting_user') - Number(a.status === 'waiting_user') ||
        Number(b.status === 'running') - Number(a.status === 'running') ||
        a.createdAt - b.createdAt,
    )
const states: Record<BotRequest['status'], Text> = {
  received: 'Queued',
  queued: 'Queued',
  waiting_host: 'Waits for the computer',
  running: 'At work',
  waiting_user: 'Waits for you',
  paused: 'Paused',
  approval_timeout: 'Nobody answered in time',
  delivered: 'Done',
  failed: 'Not done',
  cancelled: 'Cancelled',
  expired: 'Expired',
}
export const workState = (work: BotRequest): string => t(states[work.status] ?? 'At work')
export const workWords = (work: BotRequest): string =>
  [work.workspace ? '' : work.projectName, workState(work)].filter(Boolean).join(' · ')

export type StepState = 'done' | 'now' | 'bad' | 'todo'
export const steps: Text[] = ['Received', 'Work', 'Self-check', 'Handed over']
/** How far a piece of work is: taken in, worked on, checked by itself, handed over. */
export function stepsOf({ status, delivery }: BotRequest): StepState[] {
  const ended = status === 'delivered'
  const waiting = ['received', 'queued', 'waiting_host'].includes(status)
  const off = ['failed', 'approval_timeout', 'expired', 'cancelled'].includes(status)
  const checks = delivery?.checks ?? []
  const way = delivery?.steps ?? []
  return [
    waiting ? 'now' : 'done',
    ended || delivery ? 'done' : waiting ? 'todo' : off ? 'bad' : 'now',
    checks.length
      ? checks.every((c) => c.ok)
        ? 'done'
        : 'bad'
      : ended
        ? 'done'
        : delivery
          ? 'now'
          : 'todo',
    way.some((s) => s.state === 'failed')
      ? 'bad'
      : delivery && !delivery.choice && !delivery.empty && !way.every((s) => s.state === 'done')
        ? 'now'
        : ended
          ? 'done'
          : 'todo',
  ]
}
