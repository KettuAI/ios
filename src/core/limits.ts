import type { PlanLimit } from '@shared/agent-host'
import { shortLimitScope, windowParts, type WindowKind } from '@shared/plan-limits'
import { t, type Text } from '@/i18n'

/** An allowance as it stands now: one past its reset is fresh again. */
export interface Used {
  limit: PlanLimit
  percent: number
  reached: boolean
}
export const usedNow = (limit: PlanLimit, now = Date.now()): Used => {
  const fresh = limit.resetsAt !== null && limit.resetsAt <= now
  const percent = fresh ? 0 : Math.round(limit.usedPercent ?? 0)
  return { limit, percent, reached: !fresh && (limit.state === 'reached' || percent >= 100) }
}
/** The fullest allowance, a used-up one first: the one that stops the agent next. */
export function tightest(limits: readonly PlanLimit[], now = Date.now()): Used | undefined {
  return limits
    .filter((l) => l.usedPercent !== null || l.state === 'reached')
    .map((l) => usedNow(l, now))
    .sort((a, b) => Number(b.reached) - Number(a.reached) || b.percent - a.percent)[0]
}

const names: Partial<Record<WindowKind, Text>> = {
  five_hour: '5 hours',
  seven_day: '7 days',
  daily: 'Daily',
  monthly: 'Monthly',
  annual: 'Yearly',
  budget: 'Budget',
}
function windowName(limit: PlanLimit): string | null {
  const { kind, count } = windowParts(limit)
  if (kind && names[kind]) return t(names[kind])
  if (kind === 'hours' && count) return t('{n|hour|hours}', { n: count })
  if (kind === 'days' && count) return t('{n|day|days}', { n: count })
  return null
}
/** What an allowance is called, with the model it is for. Names the app does not know stand as they came. */
export function limitName(limit: PlanLimit): string {
  const name = windowName(limit)
  return name ? [name, shortLimitScope(limit)].filter(Boolean).join(' · ') : limit.label
}

/** Allowances that belong together, such as all of one family of models. */
export interface LimitGroup {
  /** Null where the plan has no other group to tell it from. */
  title: string | null
  /** The model in use draws on it. */
  current: boolean
  limits: { limit: PlanLimit; name: string }[]
}
const sizes: Partial<Record<WindowKind, number>> = {
  minutes: 1,
  five_hour: 300,
  hours: 60,
  daily: 1440,
  days: 1440,
  seven_day: 7 * 1440,
  monthly: 30 * 1440,
  annual: 365 * 1440,
}
/** How long a window runs, for the shorter one to come first. */
const lengthOf = ({ kind, count }: ReturnType<typeof windowParts>) =>
  kind ? (sizes[kind] ?? 0) * (/^(minutes|hours|days)$/.test(kind) ? (count ?? 1) : 1) : 0
/** A plan's allowances by what they count, the ones of the model in use first. */
export function groupsOf(
  limits: readonly PlanLimit[],
  holding: readonly PlanLimit[],
): LimitGroup[] {
  const all = limits
    .map((limit) => ({ limit, parts: windowParts(limit) }))
    .sort((a, b) => lengthOf(a.parts) - lengthOf(b.parts))
  const times = (scope: string) =>
    all.filter(({ parts }) => !parts.provider && parts.scope === scope).length
  const general = all.some(({ parts }) => !parts.provider && !parts.scope)
  const groups = new Map<string, LimitGroup>()
  for (const { limit, parts } of all) {
    const { provider, scope, kind } = parts
    // One allowance each for several models reads as one group, next to the one for all of them.
    const each = !provider && !!scope && !!kind && general && times(scope) === 1
    const own = [provider, scope].filter(Boolean).join(' · ')
    const key = each ? `each ${kind}` : own
    const group = groups.get(key) ?? {
      title: each ? t(kind === 'seven_day' ? 'Each model, weekly' : 'Each model') : own || null,
      current: false,
      limits: [],
    }
    group.limits.push({ limit, name: (each ? scope : windowName(limit)) ?? limit.label })
    groups.set(key, group)
  }
  const list = [...groups.values()]
  const held = new Set(holding.map((l) => l.window))
  const holds = (g: LimitGroup) => g.limits.every(({ limit }) => held.has(limit.window))
  // Where the model draws on all of them, or there is but one, nothing needs telling apart.
  const apart = list.length > 1 && !list.every(holds)
  return list
    .map((g) => ({
      ...g,
      title: g.title ?? (list.length > 1 ? t('All models') : null),
      current: apart && holds(g),
      general: !g.title,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current) || Number(b.general) - Number(a.general))
}
