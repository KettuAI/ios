import type { Project, SessionSummary } from '@shared/agent-host'
import type { BotView } from '@shared/bots'
import { t } from '@/i18n'
import { when } from '@/i18n/time'
import { askOf, useAsks } from './net/asks'
import type { Lists } from './net/lists'
import { active, doing, movedAt, outcome, placeOf, projectOf, unread, waits } from './home'

/** A project of the side panel with the sessions it shows; `project` is null for those without one. */
export interface Folder {
  key: string
  hostId: string
  project: Project | null
  sessions: SessionSummary[]
  /** How many it has in all. */
  total: number
  waiting: boolean
  running: boolean
  news: boolean
  movedAt: number
}
export interface Group {
  key: string
  name: string | null
  folders: Folder[]
}
/** What the user pinned above every computer. */
export interface Pinned {
  sessions: { hostId: string; session: SessionSummary }[]
  folders: Folder[]
}

const DAY = 86_400_000
const FEW = 6
const listed = (s: SessionSummary) =>
  !s.archivedAt && !s.empty && !s.side && !s.task && s.origin === 'user'
const weight = (s: SessionSummary) => (waits(s) ? 2 : active(s) ? 1 : 0)
/** Who waits comes first, then who works, then the newest. */
const order = (a: SessionSummary, b: SessionSummary) =>
  weight(b) - weight(a) || movedAt(b) - movedAt(a)

function folderOf(hostId: string, project: Project | null, all: SessionSummary[]): Folder {
  const sessions = all.sort(order)
  return {
    key: `${hostId}/p/${project?.path ?? ''}`,
    hostId,
    project,
    sessions: sessions.filter((s, i) => i < FEW || weight(s) > 0),
    total: sessions.length,
    waiting: sessions.some(waits),
    running: sessions.some(active),
    news: sessions.some(unread),
    movedAt: sessions.reduce((at, s) => Math.max(at, movedAt(s)), project?.lastActivityAt ?? 0),
  }
}

/** One computer's projects, in its own order and groups, each with its newest sessions. */
export function groupsOf(hostId: string, lists: Lists): { pinned: Pinned; groups: Group[] } {
  const sessions = Object.values(lists.sessions).filter(listed)
  const ids = new Set(sessions.map((s) => s.id))
  const pinned: Pinned = { sessions: [], folders: [] }
  const inside = new Map<string, SessionSummary[]>()
  for (const session of sessions) {
    if (session.parentId && ids.has(session.parentId)) continue
    if (session.pinnedAt && session.pinScope !== 'project') {
      pinned.sessions.push({ hostId, session })
      continue
    }
    const path = projectOf(lists, session)?.path ?? ''
    const held = inside.get(path)
    if (held) held.push(session)
    else inside.set(path, [session])
  }
  pinned.sessions.sort((a, b) => order(a.session, b.session))
  const groups: Group[] = [
    { key: `${hostId}/g/`, name: null, folders: [] },
    ...[...lists.groups]
      .sort((a, b) => a.order - b.order)
      .map((g): Group => ({ key: `${hostId}/g/${g.id}`, name: g.name, folders: [] })),
  ]
  const byKey = new Map(groups.map((g) => [g.key, g]))
  for (const project of lists.projects) {
    if (project.archivedAt) continue
    const folder = folderOf(hostId, project, inside.get(project.path) ?? [])
    if (project.pinnedAt && project.pinScope === 'sidebar') pinned.folders.push(folder)
    else
      (byKey.get(`${hostId}/g/${project.groupId ?? ''}`) ?? groups[0]!).folders[
        project.pinnedAt ? 'unshift' : 'push'
      ](folder)
  }
  const loose = inside.get('')
  if (loose)
    groups.push({ key: `${hostId}/g/-`, name: null, folders: [folderOf(hostId, null, loose)] })
  return { pinned, groups: groups.filter((g) => g.folders.length) }
}

/** Open until it is folded when something goes on in it or did lately; the others wait for a tap. */
export const startsOpen = (folder: Folder, now = Date.now()) =>
  folder.waiting || folder.running || now - folder.movedAt < 2 * DAY

export interface BotLine {
  state: 'waits' | 'runs' | 'done' | 'paused' | 'quiet'
  text: string
  at: string
}
/** What a Bot does now, in one line, from its chats and the work it gave out. */
export function botLine(hostId: string, bot: BotView, lists: Lists): BotLine {
  const own = Object.values(lists.sessions)
    .filter((s) => s.bot?.botId === bot.id && !s.archivedAt)
    .sort(order)
  const first = own[0]
  const at = bot.lastActivityAt ? when(bot.lastActivityAt) : ''
  const place = (s: SessionSummary) => placeOf(hostId, lists, s)
  if (bot.status === 'needs_you' || (first && waits(first))) {
    const asked = first && useAsks.getState()[`${hostId}/${first.id}`]?.[0]
    const what = asked ? askOf(asked).text : first?.title
    return {
      state: 'waits',
      text: what ? t('Waits for you: {what}', { what }) : t('It waits for you'),
      at,
    }
  }
  if (bot.paused) return { state: 'paused', text: t('Paused'), at }
  if (first && active(first)) return { state: 'runs', text: doing(place(first)), at }
  const last = own.sort((a, b) => movedAt(b) - movedAt(a))[0]
  const text = last?.lastTurn ? outcome(place(last)) : bot.description || t('Ready when you are')
  return { state: bot.unread ? 'done' : 'quiet', text, at }
}
