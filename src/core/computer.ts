import type { AgentId } from '@shared/agents'
import type { AgentStatus } from '@shared/agent-host'
import type { HostSettingsPart } from '@shared/remote/host-admin'
import type { SettingsPatch } from '@shared/settings'
import { t } from '@/i18n'
import { until } from '@/i18n/time'
import { ask, putRead, useRead } from './net/ask'
import { useHosts } from './net/hosts'
import { limitName, tightest } from './limits'
import { needsSignIn } from './models'

export const useOnline = (hostId: string) =>
  useHosts((s) => s.connections[hostId]?.state === 'online')

export const useSettings = (hostId: string): HostSettingsPart | undefined =>
  useRead(hostId, 'settings.get', undefined).data
export const putSettings = (hostId: string, settings: HostSettingsPart) =>
  putRead(hostId, 'settings.get', undefined, () => settings)
export const setSettings = (hostId: string, patch: SettingsPatch) =>
  ask(hostId, 'settings.update', { patch }).then((next) => putSettings(hostId, next))

/** The agents a computer has, in the user's order, those turned off among them. */
export function agentsOf(agents: AgentStatus[], order: readonly AgentId[] = []): AgentStatus[] {
  const at = (a: AgentStatus) => {
    const i = order.indexOf(a.id)
    return i < 0 ? order.length : i
  }
  return agents
    .filter((a) => a.registered !== false && !a.uninstalled)
    .sort((a, b) => at(a) - at(b))
}
/** What could be installed besides. */
export const offeredOf = (agents: AgentStatus[]) =>
  agents.filter((a) => a.registered === false || a.uninstalled)

/** How an agent stands, in the two places a row has for it. */
export function standing(agent: AgentStatus): { note?: string; value?: string; signIn?: boolean } {
  if (agent.disabled) return { value: t('Off') }
  if (agent.task?.state === 'running')
    return { note: agent.task.kind === 'install' ? t('Installing') : t('Updating') }
  if (agent.state === 'not-installed') return { note: t('Not installed') }
  if (needsSignIn(agent)) return { note: t('Not signed in'), signIn: true }
  const used = tightest(agent.limits)
  const plan = agent.account?.label
  if (!used) return plan ? { note: plan } : {}
  const { limit, percent } = used
  const reset =
    limit.resetsAt !== null && limit.resetsAt > Date.now()
      ? t(', resets {when}', { when: until(limit.resetsAt) })
      : ''
  return { note: limitName(limit) + reset, value: `${percent}%` }
}
