import { useEffect, useState } from 'react'
import type { MemoryEntry, MemoryOverview, MemoryScope } from '@shared/memory'
import { ask } from './net/ask'

export const scopeKey = (scope: MemoryScope) =>
  scope.layer === 'project'
    ? scope.project
    : scope.layer === 'bot'
      ? `bot ${scope.botId}`
      : 'global'
export interface Found {
  scope: MemoryScope
  entries: MemoryEntry[]
}
/** Entries that hold what was typed, in every project and in the memory for all of them. */
export function useFound(hostId: string, text: string, overview?: MemoryOverview) {
  const [found, setFound] = useState<{ for: string; all: Found[] }>()
  const query = text.trim()
  useEffect(() => {
    if (!query || !overview) return
    let live = true
    const scopes: MemoryScope[] = [
      { layer: 'global' },
      ...overview.projects
        .filter((p) => p.count || p.countUnknown)
        .map((p): MemoryScope => ({ layer: 'project', project: p.path })),
    ]
    const timer = setTimeout(() => {
      void Promise.all(
        scopes.map((scope) =>
          ask(hostId, 'memory.list', { scope, query, limit: 20 }).then(
            (entries): Found => ({ scope, entries }),
            (): Found => ({ scope, entries: [] }),
          ),
        ),
      ).then((all) => live && setFound({ for: query, all: all.filter((f) => f.entries.length) }))
    }, 220)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [hostId, query, overview])
  return query && found?.for === query ? found.all : undefined
}
