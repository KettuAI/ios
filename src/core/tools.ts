import { diffHunkStats, hunksOfDiff } from '@shared/diff-hunks'
import { diffCounts } from '@shared/tool-digest'
import type { IconName } from '@/design/Icon'
import { sentence, t, type Text } from '@/i18n'
import {
  isToolContentDigest,
  toolContentItems,
  type ThreadEntry,
  type ToolContent,
  type ToolEntry,
  type ToolKind,
} from '@shared/thread'

export type Step = ToolEntry | Extract<ThreadEntry, { kind: 'thought' }>

const icons: Record<ToolKind, IconName> = {
  read: 'source-code',
  edit: 'edit',
  delete: 'delete-02',
  move: 'file-import',
  search: 'search',
  execute: 'terminal',
  think: 'brain',
  fetch: 'globe',
  switch_mode: 'arrow-data-transfer-horizontal',
  other: 'wrench-01',
}
export const stepIcon = (step: Step): IconName =>
  step.kind === 'thought' ? 'brain' : (icons[step.toolKind] ?? icons.other)
export const isBusy = (step: Step) =>
  step.kind === 'thought'
    ? step.streaming
    : step.status === 'in_progress' || step.status === 'pending'

/** A path as it reads inside its project. */
export const shortPath = (path: string, project?: string) =>
  project && path.startsWith(`${project}/`)
    ? path.slice(project.length + 1)
    : path.replace(/^\/(Users|home)\/[^/]+\//, '~/')
export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1) || path
const firstLine = (text: string) => text.split('\n', 1)[0]!
const unquoted = (title: string) => firstLine(title).replace(/^`+|`+$/g, '')

const verbs: Partial<Record<ToolKind, [done: Text, now: Text]>> = {
  read: ['Read', 'Reading'],
  search: ['Searched', 'Searching'],
  edit: ['Edited', 'Editing'],
  delete: ['Deleted', 'Deleting'],
  move: ['Moved', 'Moving'],
  execute: ['Ran', 'Running'],
  fetch: ['Opened', 'Opening'],
}
/** A step in words: what was done, and to what. */
export function stepWords(
  step: Step,
  project?: string,
): { verb: string; what: string; mono: boolean } {
  if (step.kind === 'thought') {
    if (step.streaming) return { verb: t('Thinking'), what: '', mono: false }
    return {
      verb: step.durationMs
        ? t('Thought for {n} s', { n: Math.max(1, Math.round(step.durationMs / 1000)) })
        : t('Thought'),
      what: '',
      mono: false,
    }
  }
  const pair = verbs[step.toolKind]
  const path = step.locations[0]?.path
  const verb = pair ? t(pair[isBusy(step) ? 1 : 0]) : ''
  if (step.toolKind === 'execute')
    return step.description
      ? { verb: '', what: step.description, mono: false }
      : { verb, what: firstLine(step.rawInput ?? unquoted(step.title)), mono: true }
  if (pair && path && step.toolKind !== 'search')
    return { verb, what: shortPath(path, project), mono: true }
  const title = unquoted(step.title)
  return pair && !/\s/.test(title)
    ? { verb, what: title, mono: true }
    : { verb: '', what: title, mono: false }
}

/** A run of steps in one line. */
export function runWords(steps: Step[]): string {
  const files = (kind: ToolKind) =>
    new Set(
      steps
        .filter((s) => s.kind === 'tool' && s.toolKind === kind)
        .map((s) => (s as ToolEntry).locations[0]?.path ?? s.id),
    ).size
  const calls = (...kinds: ToolKind[]) =>
    steps.filter((s) => s.kind === 'tool' && kinds.includes(s.toolKind)).length
  const counted: [number, Text][] = [
    [files('edit'), 'edited {n|file|files}'],
    [files('delete'), 'deleted {n|file|files}'],
    [files('read'), 'read {n|file|files}'],
    [calls('search'), 'searched {n|time|times}'],
    [calls('execute'), 'ran {n|command|commands}'],
    [calls('fetch'), 'opened {n|page|pages}'],
    [calls('other', 'think', 'switch_mode', 'move'), 'used {n|tool|tools}'],
  ]
  const parts = counted.filter(([n]) => n).map(([n, text]) => t(text, { n }))
  if (parts.length) return sentence(parts.slice(0, 3))
  const thought = steps.find((s) => s.kind === 'thought')
  return thought ? stepWords(thought).verb : t('Working')
}

export type DiffContent = Extract<ToolContent, { type: 'diff' }>
export interface FileChange {
  path: string
  added: number
  removed: number
  steps: string[]
}
/** What a step changed, by file. */
export function changesOf(step: ToolEntry): FileChange[] {
  return toolContentItems(step).flatMap((item): FileChange[] => {
    if (isToolContentDigest(item))
      return item.of === 'diff'
        ? [
            {
              path: item.path,
              added: item.added ?? 0,
              removed: item.removed ?? 0,
              steps: [step.id],
            },
          ]
        : []
    if (item.type !== 'diff') return []
    const stats = diffHunkStats(item)
    const counts = stats
      ? { added: stats.additions, removed: stats.deletions }
      : diffCounts(item.oldText, item.newText)
    return [
      { path: item.path, added: counts.added ?? 0, removed: counts.removed ?? 0, steps: [step.id] },
    ]
  })
}

export interface DiffLine {
  sign: ' ' | '+' | '-' | '…'
  text: string
}
const linesOf = (text: string) => {
  const all = text.split('\n')
  if (all.at(-1) === '') all.pop()
  return all
}
/** A change as lines: what both sides begin and end with reads as context, at most three lines of it. */
function hunkLines(old: string, next: string): DiffLine[] {
  const a = linesOf(old)
  const b = linesOf(next)
  let top = 0
  while (top < a.length && top < b.length && a[top] === b[top]) top++
  let end = 0
  while (
    end < a.length - top &&
    end < b.length - top &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++
  const same = (lines: string[]): DiffLine[] => lines.map((text) => ({ sign: ' ', text }))
  return [
    ...same(a.slice(Math.max(0, top - 3), top)),
    ...a.slice(top, a.length - end).map((text): DiffLine => ({ sign: '-', text })),
    ...b.slice(top, b.length - end).map((text): DiffLine => ({ sign: '+', text })),
    ...same(a.slice(a.length - end, a.length - end + 3)),
  ]
}
export function diffLines(diff: DiffContent): DiffLine[] {
  const hunks = hunksOfDiff(diff)
  if (!hunks?.length) return hunkLines(diff.oldText ?? '', diff.newText)
  return hunks.flatMap((hunk, i): DiffLine[] => [
    ...(i ? [{ sign: '…', text: '' } as DiffLine] : []),
    ...hunkLines(hunk.oldText, hunk.newText),
  ])
}
