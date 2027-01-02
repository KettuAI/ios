import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import type {
  AgentOptions,
  AgentStatus,
  HostEvent,
  Project,
  SessionSummary,
} from '@shared/agent-host'
import type { BotList, BotRequest, BotView } from '@shared/bots'
import type { ProjectGroup } from '@shared/project-groups'
import { putLoad } from '../load'
import { request } from './hosts'

/** What one computer has: the newest word on each of its lists. */
export interface Lists {
  loaded: boolean
  projects: Project[]
  groups: ProjectGroup[]
  sessions: Record<string, SessionSummary>
  bots: BotView[]
  /** The work those Bots gave out, the open and the newest. */
  work: BotRequest[]
  agents: AgentStatus[]
  options: Record<string, AgentOptions>
  /** A session this phone had made ready, outside of the list until its first message. */
  prepared?: SessionSummary
}
const empty: Lists = {
  loaded: false,
  projects: [],
  groups: [],
  sessions: {},
  bots: [],
  work: [],
  agents: [],
  options: {},
}
export const useLists = create<Record<string, Lists>>(() => ({}))
export const listsOf = (hostId: string) => useLists.getState()[hostId] ?? empty
export const useHostLists = (hostId: string) => useLists((s) => s[hostId] ?? empty)
export const useSummary = (hostId: string, sessionId: string) =>
  useLists((s) => s[hostId]?.sessions[sessionId])

const change = (hostId: string, next: (lists: Lists) => Partial<Lists>) =>
  useLists.setState((all) => {
    const was = all[hostId] ?? empty
    return { [hostId]: { ...was, ...next(was) } }
  })

const byId = <T extends { id: string }>(items: T[]) =>
  Object.fromEntries(items.map((i) => [i.id, i]))
const cacheKey = (hostId: string) => `kettu.lists.${hostId}`
const timers = new Map<string, ReturnType<typeof setTimeout>>()
/** Keeps the lists for the next start, a while after they last changed. */
function keep(hostId: string) {
  clearTimeout(timers.get(hostId))
  timers.set(
    hostId,
    setTimeout(() => {
      const lists = listsOf(hostId)
      const sessions = Object.values(lists.sessions)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 300)
      void AsyncStorage.setItem(
        cacheKey(hostId),
        JSON.stringify({
          projects: lists.projects,
          groups: lists.groups,
          sessions,
          bots: lists.bots,
        }),
      )
    }, 4000),
  )
}

export async function restoreLists(hostId: string): Promise<void> {
  const text = await AsyncStorage.getItem(cacheKey(hostId)).catch(() => null)
  if (!text || listsOf(hostId).loaded) return
  const { projects, groups = [], sessions, bots } = JSON.parse(text)
  change(hostId, () => ({
    projects,
    groups,
    sessions: byId(sessions as SessionSummary[]),
    bots,
  }))
}

/** One list that cannot be read leaves the others as they come. */
export async function readLists(hostId: string): Promise<void> {
  const read = <T>(method: string, params: unknown, put: (result: T) => Partial<Lists>) =>
    request<T>(hostId, method, params).then(
      (result) => change(hostId, () => put(result)),
      (error) => console.warn(`${method}: ${error?.message ?? error}`),
    )
  await Promise.all([
    read<Project[]>('projects.list', undefined, (projects) => ({ projects })),
    read<ProjectGroup[]>('projects.groups', undefined, (groups) => ({ groups })),
    read<SessionSummary[] | { changed: SessionSummary[] }>(
      'sessions.list',
      { excludeArchived: true },
      (result) => ({
        sessions: byId(Array.isArray(result) ? result : result.changed),
      }),
    ),
    read<BotList>('bots.list', undefined, ({ bots, requests }) => ({
      bots,
      work: requests ?? [],
    })),
    read<AgentStatus[]>('agents.list', undefined, (agents) => ({ agents })),
    read<AgentOptions[]>('agents.options', undefined, (all) => ({
      options: Object.fromEntries(all.map((o) => [o.agentId, o])),
    })),
  ])
  change(hostId, () => ({ loaded: true }))
  keep(hostId)
}

/** Summaries of running sessions come many times a second; they are drawn a few times. */
const waiting = new Map<string, Map<string, SessionSummary>>()
let timer: ReturnType<typeof setTimeout> | null = null
function flush() {
  timer = null
  for (const [hostId, summaries] of waiting) {
    change(hostId, ({ sessions }) => ({
      sessions: { ...sessions, ...Object.fromEntries(summaries) },
    }))
    keep(hostId)
  }
  waiting.clear()
}
export function putSummary(hostId: string, summary: SessionSummary) {
  const all = waiting.get(hostId) ?? new Map()
  waiting.set(hostId, all.set(summary.id, summary))
  timer ??= setTimeout(flush, 120)
}

export function onListEvent(hostId: string, event: HostEvent): void {
  switch (event.type) {
    case 'session.summary': {
      const { summary } = event
      if (!summary.prepared) return putSummary(hostId, summary)
      return change(hostId, ({ prepared }) =>
        prepared?.id === summary.id ? { prepared: summary } : {},
      )
    }
    case 'host.load':
      return putLoad(hostId, event.load)
    case 'session.removed':
      waiting.get(hostId)?.delete(event.sessionId)
      if (event.prepared)
        return change(hostId, ({ prepared }) =>
          prepared?.id === event.sessionId ? { prepared: undefined } : {},
        )
      return change(hostId, ({ sessions }) => {
        const { [event.sessionId]: _, ...rest } = sessions
        return { sessions: rest }
      })
    case 'projects.changed':
      return change(hostId, () => ({
        projects: event.projects,
        ...(event.projectGroups ? { groups: event.projectGroups } : {}),
      }))
    case 'bot.changed':
      return change(hostId, ({ bots }) => ({
        bots: bots.some((b) => b.id === event.bot.id)
          ? bots.map((b) => (b.id === event.bot.id ? event.bot : b))
          : [...bots, event.bot],
      }))
    case 'bot.request':
      return change(hostId, ({ work }) => ({
        work: [event.request, ...work.filter((w) => w.id !== event.request.id)],
      }))
    case 'bot.requestsRemoved':
      return change(hostId, ({ work }) => ({
        work: work.filter((w) => !event.requestIds.includes(w.id)),
      }))
    case 'bot.removed':
      return change(hostId, ({ bots }) => ({ bots: bots.filter((b) => b.id !== event.botId) }))
    case 'agent.status':
      return change(hostId, ({ agents }) => ({
        agents: agents.some((a) => a.id === event.status.id)
          ? agents.map((a) => (a.id === event.status.id ? event.status : a))
          : [...agents, event.status],
      }))
    case 'agent.removed':
      return change(hostId, ({ agents }) => ({
        agents: agents.filter((a) => a.id !== event.agentId),
      }))
    case 'agent.options':
      return change(hostId, ({ options }) => ({
        options: { ...options, [event.options.agentId]: event.options },
      }))
  }
}

export function dropLists(hostId: string): void {
  useLists.setState((all) => {
    const { [hostId]: _, ...rest } = all
    return rest
  }, true)
  void AsyncStorage.removeItem(cacheKey(hostId))
}
