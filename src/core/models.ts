import type { AgentOptions, AgentStatus } from '@shared/agent-host'
import type { ConfigOption } from '@shared/config-option'
import { levelName } from './options'

export type Choice = NonNullable<ConfigOption['choices']>[number]
export type Picks = Record<string, string | boolean>

/** From 1 to 5. No agent reports these, so a model of a family not listed shows none. */
export interface Rating {
  speed: number
  quality: number
  cost: number
}
const families: [RegExp, speed: number, quality: number, cost: number][] = [
  [/fable/i, 1, 5, 5],
  [/opus/i, 2, 5, 4],
  [/sonnet/i, 4, 4, 3],
  [/haiku/i, 5, 3, 1],
  [/\bsol\b|-sol\b/i, 2, 5, 4],
  [/astra/i, 1, 5, 5],
  [/terra/i, 3, 4, 3],
  [/luna/i, 5, 3, 2],
  // A vendor's fast tier before the vendor's own row.
  [/flash|lite|turbo/i, 5, 3, 1],
  // Before the mini row, which their names contain.
  [/gemini/i, 3, 5, 3],
  [/minimax/i, 3, 4, 1],
  [/nano/i, 5, 2, 1],
  [/mini/i, 5, 3, 1],
  [/deepseek/i, 3, 4, 1],
  [/kimi|\bk2\b/i, 3, 4, 2],
  [/qwen/i, 3, 4, 2],
  [/glm/i, 3, 4, 2],
  [/grok/i, 3, 4, 3],
  [/gpt-?oss/i, 4, 3, 1],
  [/codex/i, 3, 4, 3],
  [/gpt-?\d/i, 3, 4, 3],
  [/\bo[134]\b/i, 2, 5, 4],
]
const within = (n: number) => Math.min(5, Math.max(1, n))
/** An older version rates a step lower, a long context costs a step more. */
export function ratingOf(choice: Choice): Rating | undefined {
  // The agent's Default takes the bars of the model its description names.
  const plain = /^default/i.test(choice.value) || /^default/i.test(choice.name)
  const text = plain ? (choice.description ?? '') : `${choice.value} ${choice.name}`
  const found = families.find(([family]) => family.test(text))
  if (!found) return undefined
  const [, speed, quality, cost] = found
  return {
    speed,
    quality: within(quality - (/older/i.test(choice.group ?? '') ? 1 : 0)),
    cost: within(cost + (/\b1m\b|1m context|\[1m\]/i.test(text) ? 1 : 0)),
  }
}

const vendors: [RegExp, agents: string[]][] = [
  [/claude|\bfable\b|\bopus\b|\bsonnet\b|\bhaiku\b/i, ['claude-code']],
  [/deepseek/i, ['deepseek']],
  [/gemini|gemma/i, ['antigravity', 'gemini']],
  [/kimi|moonshot/i, ['kimi']],
  [/\bglm|zhipu/i, ['glm']],
  [/grok/i, ['grok']],
  [/minimax/i, ['minimax']],
  [/qwen/i, ['qwen']],
  [/mistral|devstral|codestral|magistral/i, ['mistral-vibe']],
  [/\bmuse\b/i, ['muse']],
  [/gpt|openai|codex|\bo[1-9]\b|\bastra\b|\bsol\b|\bterra\b|\bluna\b/i, ['codex']],
]
const harnessOf = (agentId: string) => agentId.split('~', 1)[0]!
/** The agent whose mark stands for a model's vendor: the session's own when it is one of the vendor's. */
export function markOf(choice: Choice, agentId: string): string {
  const name = choice.name.split(/\s+[·(]/, 1)[0]!
  for (const text of [name, choice.value]) {
    const agents = vendors.find(([vendor]) => vendor.test(text))?.[1]
    if (agents) return agents.includes(harnessOf(agentId)) ? agentId : agents[0]!
  }
  return agentId
}
/** A name without what qualifies it, which goes on a line of its own: "Opus 5.5 (1M context)". */
export function wordsOf(choice: Choice): { name: string; line?: string } {
  const at = choice.name.search(/\s+[·(]/)
  if (at < 0) return { name: choice.name, line: choice.description }
  const rest = choice.name
    .slice(at)
    .trim()
    .replace(/^·\s*/, '')
    .replace(/^\((.*)\)$/, '$1')
  const line = [rest.charAt(0).toUpperCase() + rest.slice(1), choice.description]
  return { name: choice.name.slice(0, at), line: line.filter(Boolean).join(' · ') }
}

const isDefault = (choice: Stop) =>
  /^default$/i.test(choice.value) || /^default\b/i.test(choice.name)
export interface Stop {
  value: string
  name: string
}
/** The levels of an option, its Default first, without the heading some agents repeat in each. */
export function stopsOf(option: ConfigOption): { stops: Stop[]; shown?: Stop } {
  const all = option.choices ?? []
  const heading = `${option.name.toLowerCase()}:`
  let levels = all.filter((c) => !isDefault(c)).map(({ value, name }) => ({ value, name }))
  if (levels.length && levels.every((l) => l.name.toLowerCase().startsWith(heading)))
    levels = levels.map((l) => ({ ...l, name: l.name.slice(heading.length).trim() }))
  const own = all.find(isDefault)
  const first = own && { value: own.value, name: own.name.replace(/\s*[(（].*$/, '') || own.name }
  const named = levels.map((l) => ({ ...l, name: levelName(l.value, l.name) }))
  const stops = first ? [first, ...named] : named
  return {
    stops,
    shown:
      stops.find((s) => s.value === option.value) ??
      first ??
      named[Math.floor((named.length - 1) / 2)],
  }
}

/** The level in use, where it is not just the agent's Default. */
export function levelOf(options: ConfigOption[]): string | undefined {
  const option = options.find((o) => o.category === 'thought_level' && o.type !== 'boolean')
  const shown = option && stopsOf(option).shown
  return shown && !isDefault(shown) ? shown.name : undefined
}

const takes = (option: ConfigOption, value: string | boolean | undefined) =>
  typeof value === 'boolean'
    ? option.type === 'boolean'
    : value !== undefined && !!option.choices?.some((c) => c.value === value)
/** The options of an agent that is only looked at: its own, then what was used last, then what is picked here. */
export function startConfig(from: AgentOptions, picks: Picks = {}): ConfigOption[] {
  const carried = new Set([
    ...from.config
      .filter((o) => ['model', 'model_config', 'thought_level'].includes(o.category))
      .map((o) => o.id),
    ...Object.values(from.levels ?? {}).map((o) => o.id),
  ])
  const values: Picks = {
    ...Object.fromEntries(Object.entries(from.remembered ?? {}).filter(([id]) => carried.has(id))),
    ...picks,
  }
  const model = from.config.find((o) => o.category === 'model' && o.type !== 'boolean')
  const wanted = model && values[model.id]
  const active = model && takes(model, wanted) ? wanted : model?.value
  // Levels differ by model, so the one shown is what that model offered when last seen.
  const none = typeof active === 'string' && !!from.noLevels?.includes(active)
  const level = typeof active === 'string' && !none ? from.levels?.[active] : undefined
  const had = from.config.some((o) => o.category === 'thought_level')
  return from.config
    .flatMap((o) =>
      o.category === 'thought_level'
        ? none
          ? []
          : [level ?? o]
        : o === model && level && !had
          ? [o, level]
          : [o],
    )
    .map((o) => (takes(o, values[o.id]) ? { ...o, value: values[o.id]! } : o))
}

const missing = new Set(['not-installed', 'node-missing', 'node-outdated'])
const isReady = (a: AgentStatus) => !missing.has(a.state) && a.package?.installed !== false
/** The agents a menu lists: the computer's own that can start, the installed ones first. */
export function menuAgents(agents: AgentStatus[]): AgentStatus[] {
  const listed = agents.filter(
    (a) =>
      a.registered !== false &&
      a.disabled !== true &&
      !a.hidden &&
      !missing.has(a.state) &&
      (a.package?.installed !== false || !!(a as { cli?: unknown }).cli),
  )
  return [...listed.filter(isReady), ...listed.filter((a) => !isReady(a))]
}
export const needsSignIn = (a: AgentStatus) =>
  a.signIn === 'required' && !a.officialDisabled && !a.hasUsableProvider

/** The first few models, the one in use always among them. */
export function shortList(choices: Choice[], chosen: unknown, rows = 5): Choice[] {
  const first = choices.slice(0, rows)
  const used = choices.find((c) => c.value === chosen)
  return !used || first.includes(used) ? first : [...first.slice(0, rows - 1), used]
}
