import type { Project, SessionSummary } from '@shared/agent-host'
import type { BotView } from '@shared/bots'
import { t } from '@/i18n'
import { lasting, when } from '@/i18n/time'
import type { Lists } from './net/lists'
import { baseName, shortPath } from './tools'

/** A session and the computer it is on. */
export interface Place {
  hostId: string
  session: SessionSummary
  project?: Project
  bot?: BotView
}

export const waits = (s: SessionSummary) =>
  s.permissionCount > 0 || s.status === 'awaiting_permission'
export const active = (s: SessionSummary) => s.status === 'running' || s.status === 'starting'
export const unread = (s: SessionSummary) => s.attention === 'unread' || s.attention === 'error'
/** When it last moved for the user: what an agent does by itself does not bring it up. */
export const movedAt = (s: SessionSummary) =>
  Math.max(s.userTurnAt ?? 0, s.lastTurn?.endedAt ?? 0) || s.updatedAt
const shown = (s: SessionSummary) => !s.archivedAt && !s.empty && !s.side

/** The folder a session works in: its project's, or the one of its own worktree. */
export const folderOf = (s: SessionSummary): string =>
  s.worktree?.cwd || s.worktree?.path || s.projectPath
/** The project a session belongs to, by the folder it works in. */
export function projectOf(lists: Lists, s: SessionSummary): Project | undefined {
  if (s.scratch) return undefined
  const path = s.projectOwner ?? s.projectPath
  return (
    lists.projects.find((p) => p.path === path) ??
    lists.projects.find((p) => p.folders?.includes(s.projectPath))
  )
}
export const projectName = ({ session, project }: Place) =>
  project?.name ?? (session.scratch || !session.projectPath ? '' : baseName(session.projectPath))

export function placeOf(hostId: string, lists: Lists, session: SessionSummary): Place {
  const bot = session.bot && lists.bots.find((b) => b.id === session.bot!.botId)
  return { hostId, session, project: projectOf(lists, session), ...(bot ? { bot } : {}) }
}

export interface Home {
  asks: Place[]
  running: Place[]
  news: Place[]
}
/** What Home tells: who waits for the user, what is under way, and what ended since they last looked. */
export function homeOf(all: Record<string, Lists>, only?: string | null): Home {
  const home: Home = { asks: [], running: [], news: [] }
  for (const [hostId, lists] of Object.entries(all)) {
    if (only && only !== hostId) continue
    for (const session of Object.values(lists.sessions)) {
      if (!shown(session)) continue
      // A parent counts what waits below it too; only the session that asks is shown.
      if (waits(session)) {
        if ((session.directPermissionCount ?? session.permissionCount) > 0)
          home.asks.push(placeOf(hostId, lists, session))
      } else if (session.origin === 'subagent') continue
      else if (active(session)) home.running.push(placeOf(hostId, lists, session))
      else if (unread(session)) home.news.push(placeOf(hostId, lists, session))
    }
  }
  const newest = (a: Place, b: Place) => movedAt(b.session) - movedAt(a.session)
  home.asks.sort((a, b) => a.session.updatedAt - b.session.updatedAt)
  home.running.sort(newest)
  home.news.sort(newest)
  return home
}

export const titleOf = ({ session, bot }: Place) => bot?.name ?? session.title ?? t('New session')

const phases = {
  read: 'Reading {what}',
  edit: 'Editing {what}',
  delete: 'Deleting {what}',
  search: 'Searching {what}',
  execute: 'Running {what}',
  fetch: 'Opening {what}',
} as const
/** What a running session does now, in one line. */
export function doing({ session: s }: Place): string {
  const now = s.activity
  if (now) {
    const text = phases[now.toolKind as keyof typeof phases]
    const what = now.detail ?? now.title
    return text ? t(text, { what: shortPath(what, folderOf(s)) }) : now.title
  }
  return s.plan?.current?.text ?? (s.status === 'starting' ? t('Starting') : t('Thinking'))
}
/** How far it is: the steps of its plan, else how long it has worked. */
export function farOf({ session: s }: Place, now = Date.now()): string {
  if (s.plan && s.plan.total > 1) return `${s.plan.done}/${s.plan.total}`
  const took = s.turnStartedAt ? now - s.turnStartedAt : 0
  return took >= 60_000 ? lasting(took) : ''
}
/** How a session ended, in one line. */
export function outcome({ session: s }: Place): string {
  const last = s.lastTurn
  if (s.attention === 'error' || s.status === 'failed')
    return last?.error ?? s.error ?? t('It stopped with an error')
  if (last?.summary) return last.summary
  if (last?.changedFiles) return t('Changed {n|file|files}', { n: last.changedFiles })
  if (s.pr) return t('Pull request #{n}', { n: s.pr.number })
  return t('Done')
}
export const endedWhen = ({ session }: Place) => when(movedAt(session))
