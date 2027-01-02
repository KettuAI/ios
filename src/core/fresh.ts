import { useEffect } from 'react'
import { create } from 'zustand'
import type {
  AgentOptions,
  KettuRole,
  Project,
  SessionCreateWorktree,
  SessionSummary,
} from '@shared/agent-host'
import { branchProblem, fillBranchTemplate } from '@shared/branch-name'
import type { ConfigOption } from '@shared/config-option'
import type { GitStatus } from '@shared/git'
import type { UserContent } from '@shared/thread'
import { currentLanguage, t } from '@/i18n'
import { keepSaid } from './drafts'
import { menuAgents, startConfig, type Picks } from './models'
import { request, useHosts } from './net/hosts'
import { putSummary, useHostLists, useLists } from './net/lists'
import { setPrefs, usePrefs } from './prefs'
import { textOf } from './rows'

/** Where the next session is to work, and with whom. */
interface Fresh {
  hostId: string
  /** The project's folder; null for none. */
  project: string | null
  agentId: string
  picks: Picks
  role: KettuRole | null
  /** What the role suggested that the agent's options are not known for yet. */
  wanted: { model?: string; effort?: string }
  /** What the computer's prepared session was opened for. */
  held: string | null
  /** The project's checkout as last read, by `placeOf`. */
  git: Record<string, GitStatus | undefined>
  /** The base picked for the next worktree of a project; none is its current branch. */
  bases: Record<string, string | undefined>
  /** Each project's template for the names of its branches. */
  templates: Record<string, string | undefined>
  /** What the user wrote for the next branch; empty lets Kettu name it. */
  slug: string
}
export const useFresh = create<Fresh>(() => ({
  hostId: '',
  project: null,
  agentId: '',
  picks: {},
  role: null,
  wanted: {},
  held: null,
  git: {},
  bases: {},
  templates: {},
  slug: '',
}))
const set = useFresh.setState
const placeOf = (hostId: string, project: string) => `${hostId}\n${project}`
const isOnline = (hostId: string) => useHosts.getState().connections[hostId]?.state === 'online'

/** The projects one picks from, the last opened first. */
export const openProjects = (projects: Project[], keep?: string | null) =>
  projects
    .filter((p) => !p.archivedAt || p.path === keep)
    .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)

/** Begins where the last session was started, on the computer that is shown if only one is. */
export function beginFresh(at: { hostId?: string | null; project?: string | null } = {}): void {
  const { hosts } = useHosts.getState()
  const all = useLists.getState()
  const mine = (hostId: string) =>
    Object.values(all[hostId]?.sessions ?? {})
      .filter((s) => s.origin === 'user' && !s.parentId && !s.archivedAt)
      .sort((a, b) => b.createdAt - a.createdAt)[0]
  const wanted = hosts.filter((h) => !at.hostId || h.id === at.hostId)
  const last = wanted
    .map((h) => ({ hostId: h.id, session: mine(h.id) }))
    .filter((l): l is { hostId: string; session: SessionSummary } => !!l.session)
    .sort((a, b) => b.session.createdAt - a.session.createdAt)
  const pick = last.find((l) => isOnline(l.hostId)) ?? last[0]
  const host =
    pick?.hostId ?? (wanted.find((h) => isOnline(h.id)) ?? wanted[0] ?? hosts[0])?.id ?? ''
  const { projects = [] } = all[host] ?? {}
  const was = pick?.session
  const path = was && !was.scratch ? (was.projectOwner ?? was.projectPath) : null
  const known = was?.scratch ? null : (projects.find((p) => p.path === path)?.path ?? undefined)
  set({
    hostId: host,
    project:
      at.project !== undefined
        ? at.project
        : known !== undefined
          ? known
          : (openProjects(projects)[0]?.path ?? null),
    agentId: was?.agentId ?? '',
    picks: {},
    role: null,
    wanted: {},
    slug: '',
  })
}
export function workIn(hostId: string, project: string | null): void {
  const was = useFresh.getState()
  set({
    hostId,
    project,
    slug: '',
    // Another computer has other agents, options and roles.
    ...(was.hostId === hostId ? {} : { agentId: '', picks: {}, role: null, wanted: {} }),
  })
}

/** An option as it is with what was picked here and is still on its way. */
const showing = (config: ConfigOption[], known: AgentOptions | undefined, picks: Picks) =>
  Object.keys(picks).length
    ? startConfig({ ...(known ?? { agentId: '' }), config, remembered: {} } as AgentOptions, picks)
    : config
const none: ConfigOption[] = []
/** Who would do the work and how, read anew while a drawer over the page is open. */
export function useFreshSeat() {
  const { hostId, agentId: picked, project, picks, held } = useFresh()
  const lists = useHostLists(hostId)
  const agents = menuAgents(lists.agents)
  const agentId = agents.some((a) => a.id === picked) ? picked : (agents[0]?.id ?? '')
  const key = `${placeOf(hostId, project ?? '')}\n${agentId}`
  const prepared = held === key && lists.prepared?.agentId === agentId ? lists.prepared : undefined
  const known = lists.options[agentId]
  const options = prepared?.prepared
    ? showing(prepared.prepared.config, known, picks)
    : known
      ? startConfig(known, picks)
      : none
  return { hostId, agentId, options, running: false, key, prepared }
}
export type FreshSeat = ReturnType<typeof useFreshSeat>

/** Changes that are on their way to the prepared session; the first message waits for them. */
let setting: Promise<unknown>[] = []
function tell(hostId: string, sessionId: string, optionId: string, value: string | boolean) {
  const done = request(hostId, 'sessions.setConfigOption', { sessionId, optionId, value }).then(
    () => {
      const { picks } = useFresh.getState()
      if (picks[optionId] !== value) return
      const { [optionId]: _, ...rest } = picks
      set({ picks: rest })
    },
    // It stays among the picks, which the start of the session carries.
    () => undefined,
  )
  setting = [...setting, done]
}
export function pickOption(seat: FreshSeat, optionId: string, value: string | boolean): void {
  set(({ picks }) => ({ picks: { ...picks, [optionId]: value } }))
  if (seat.prepared) tell(seat.hostId, seat.prepared.id, optionId, value)
}
export const pickAgent = (agentId: string, picks: Picks) => set({ agentId, picks })

const fits = (wanted: string, option?: ConfigOption) => {
  const text = wanted.trim().toLowerCase()
  const choices = option?.choices ?? []
  return (
    choices.find((c) => c.value.toLowerCase() === text || c.name.toLowerCase() === text) ??
    choices.find((c) => c.name.toLowerCase().includes(text) || c.value.toLowerCase().includes(text))
  )?.value
}
/** Starts as a role, on the agent it suggests where the computer has it. */
export function playRole(seat: FreshSeat, role: KettuRole | null): void {
  const { agent, model, effort } = role?.suggests ?? {}
  const agents = menuAgents(useLists.getState()[seat.hostId]?.agents ?? [])
  const found =
    agent && (agents.find((a) => a.id === agent) ?? agents.find((a) => a.harnessId === agent))
  set({
    role,
    wanted: { model, effort },
    ...(found && found.id !== seat.agentId ? { agentId: found.id, picks: {} } : {}),
  })
}
/** What a role suggests is picked once the agent's options are there: first the model, whose levels differ. */
function followRole(seat: FreshSeat): void {
  const { wanted } = useFresh.getState()
  if (!seat.options.length) return
  for (const [name, category] of [
    ['model', 'model'],
    ['effort', 'thought_level'],
  ] as const) {
    const text = wanted[name]
    if (!text) continue
    set({ wanted: { ...wanted, [name]: undefined } })
    const option = seat.options.find((o) => o.category === category && o.type !== 'boolean')
    const value = fits(text, option)
    if (option && value !== undefined && value !== option.value) pickOption(seat, option.id, value)
    return
  }
}

/** Has the computer start the agent while the message is still being written, so its answer comes sooner. */
export function usePreparing(seat: FreshSeat): void {
  const { hostId, agentId, key } = seat
  const project = useFresh((s) => s.project)
  const wanted = useFresh((s) => s.wanted)
  const online = useHosts((s) => s.connections[hostId]?.state === 'online')
  useEffect(() => {
    if (!online || !agentId) return
    let stale = false
    const open = async () => {
      const sent = useFresh.getState().picks
      const summary = await request<SessionSummary>(hostId, 'sessions.prepare', {
        agentId,
        projectPath: project,
        options: sent,
      }).catch(() => null)
      if (!summary || stale) return
      useLists.setState((all) =>
        all[hostId] ? { [hostId]: { ...all[hostId], prepared: summary } } : {},
      )
      set({ held: key })
      for (const [id, value] of Object.entries(useFresh.getState().picks))
        if (sent[id] !== value) tell(hostId, summary.id, id, value)
        else
          set(({ picks }) => {
            const { [id]: _, ...rest } = picks
            return { picks: rest }
          })
    }
    // Who looks through the projects passes many.
    const timer = setTimeout(() => void open(), 250)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [online, hostId, agentId, project, key])
  useEffect(() => followRole(seat), [seat.options.length, seat.agentId, wanted])
}

/** Reads the project's checkout, which a worktree is cut from. */
export function useCheckout(): GitStatus | undefined {
  const { hostId, project } = useFresh()
  const online = useHosts((s) => s.connections[hostId]?.state === 'online')
  const at = placeOf(hostId, project ?? '')
  useEffect(() => {
    if (!online || !project) return
    void request<GitStatus>(hostId, 'git.status', { projectPath: project }).then(
      (status) => set(({ git }) => ({ git: { ...git, [at]: status } })),
      () => undefined,
    )
  }, [online, hostId, project, at])
  const status = useFresh((s) => s.git[at])
  // Nothing can be cut from a repository without a commit.
  return project && status?.repo && status.head.oid ? status : undefined
}

// ---- where it works: the project's folder, or a worktree of its own
export const currentOf = ({ head }: GitStatus) => head.branch ?? head.oid ?? 'HEAD'
/** A commit short, a branch whole. */
export const refName = ({ head }: GitStatus, ref: string) =>
  !head.branch && ref === head.oid ? ref.slice(0, 7) : ref
export const uncommitted = ({ changes: c }: GitStatus) =>
  c.staged + c.unstaged + c.untracked + c.conflicted

/** Whether the project's next session gets a worktree: as picked here last, else as the project says. */
export function useApart(): boolean {
  const { hostId, project } = useFresh()
  const picked = usePrefs((s) => s.apart[placeOf(hostId, project ?? '')])
  const { projects } = useHostLists(hostId)
  return picked ?? projects.find((p) => p.path === project)?.worktreeDefault === 'worktree'
}
export function setApart(apart: boolean): void {
  const { hostId, project } = useFresh.getState()
  setPrefs({
    apart: { ...usePrefs.getState().apart, [placeOf(hostId, project ?? '')]: apart },
  })
}
/** The base the next worktree is cut from, when it is not the current branch. */
export const useBase = () => useFresh((s) => s.bases[placeOf(s.hostId, s.project ?? '')])
export const setBase = (base?: string) =>
  set((s) => ({ bases: { ...s.bases, [placeOf(s.hostId, s.project ?? '')]: base } }))

const templateOf = async (hostId: string, project: string) =>
  (
    await request<{ branchTemplate: string }>(hostId, 'projects.worktreeSettings', {
      path: project,
    })
  ).branchTemplate
const SLUG = '{slug}'
/** The text the project puts around the name one writes for a branch. */
export function useFrame(): { before: string; after: string } | undefined {
  const { hostId, project } = useFresh()
  const at = placeOf(hostId, project ?? '')
  useEffect(() => {
    if (!project) return
    void templateOf(hostId, project).then(
      (template) => set(({ templates }) => ({ templates: { ...templates, [at]: template } })),
      () => undefined,
    )
  }, [hostId, project, at])
  const template = useFresh((s) => s.templates[at])
  return template === undefined ? undefined : frameOf(template)
}
export function frameOf(template: string): { before: string; after: string } {
  const filled = fillBranchTemplate(template.trim() || SLUG, { slug: SLUG, type: 'feat' } as never)
  const [before, ...after] = (filled ?? SLUG).split(SLUG)
  return after.length ? { before: before!, after: after.join('') } : { before: '', after: '' }
}
/** Whether Git takes the branch as it was named here. */
export const takesBranch = (frame: { before: string; after: string } | undefined, slug: string) =>
  !slug || branchProblem(`${frame?.before ?? ''}${slug}${frame?.after ?? ''}`) === null

// ---- the start
let attempt: { body: string; id: string } | null = null
const fresh = () =>
  [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')

/** Starts the session with its first message, and says which it is. */
export async function startFresh(
  seat: FreshSeat,
  content: UserContent[],
  apart: boolean,
): Promise<{ hostId: string; sessionId: string }> {
  const { hostId, agentId, prepared } = seat
  await Promise.all(setting)
  setting = []
  const { project, picks, role, slug, git, bases, templates } = useFresh.getState()
  const at = placeOf(hostId, project ?? '')
  const status = git[at]
  let worktree: SessionCreateWorktree | undefined
  // A checkout not read yet may well be one: what was asked for never quietly becomes the folder.
  if (apart && project && (!status || (status.repo && status.head.oid))) {
    const frame = slug ? frameOf(templates[at] ?? (await templateOf(hostId, project))) : undefined
    if (!takesBranch(frame, slug)) throw new Error(t('Git does not take this name for a branch.'))
    worktree = {
      base: bases[at] ?? (status ? currentOf(status) : 'HEAD'),
      ...(frame ? { branch: `${frame.before}${slug}${frame.after}` } : {}),
    }
  }
  const body = {
    agentId,
    projectPath: project,
    options: startValues(seat.options, picks),
    prompt: content,
    ...(prepared ? { preparedId: prepared.id } : {}),
    ...(worktree ? { worktree } : {}),
    ...(role ? { role: role.ref } : {}),
    language: currentLanguage(),
  }
  // The same start tried again, its answer lost on the way, is not a second session.
  const text = JSON.stringify(body)
  if (attempt?.body !== text) attempt = { body: text, id: fresh() }
  const summary = await request<SessionSummary>(hostId, 'sessions.create', {
    ...body,
    requestId: attempt.id,
  })
  attempt = null
  putSummary(hostId, summary)
  keepSaid(textOf(content))
  set({ held: null, slug: '', role: null, wanted: {}, picks: {} })
  return { hostId, sessionId: summary.id }
}
const carried = new Set(['mode', 'model', 'model_config', 'thought_level'])
/** Each option as it is shown; one of another kind only when it was picked. */
function startValues(options: ConfigOption[], picks: Picks): Picks {
  return Object.fromEntries(
    options
      .filter((o) => carried.has(o.category) || picks[o.id] !== undefined)
      .map((o) => [o.id, o.value as string | boolean]),
  )
}
