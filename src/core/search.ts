import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useMemo, useState } from 'react'
import { create } from 'zustand'
import type { ConversationHit, Project } from '@shared/agent-host'
import type { BotView } from '@shared/bots'
import { foldText, longEnough, queryWords } from '@shared/search-fold'
import { movedAt, placeOf, titleOf, type Place } from './home'
import { nameOf, request, useHosts } from './net/hosts'
import { useLists, type Lists } from './net/lists'

// ---- what was opened on this phone
const KEY = 'kettu.opened'
const MANY = 12
const useOpened = create<{ opened: string[] }>(() => ({ opened: [] }))
/** Remembers a session or, by its folder, a project as the one opened last. */
export function keepOpened(hostId: string, id: string): void {
  const key = `${hostId}/${id}`
  const { opened } = useOpened.getState()
  if (opened[0] === key) return
  const next = [key, ...opened.filter((o) => o !== key)].slice(0, MANY)
  useOpened.setState({ opened: next })
  void AsyncStorage.setItem(KEY, JSON.stringify(next))
}
export async function loadOpened(): Promise<void> {
  const text = await AsyncStorage.getItem(KEY).catch(() => null)
  if (text) useOpened.setState({ opened: JSON.parse(text) as string[] })
}

const listed = (lists: Lists) =>
  Object.values(lists.sessions).filter(
    (s) => !s.archivedAt && !s.empty && !s.side && s.origin !== 'subagent',
  )
/** Before anything is typed: what was opened last, then what moved last. */
export function useRecent(rows = 8): Place[] {
  const all = useLists()
  const { opened } = useOpened()
  return useMemo(() => {
    const places = Object.entries(all).flatMap(([hostId, lists]) =>
      listed(lists).map((session) => placeOf(hostId, lists, session)),
    )
    const at = (p: Place) => {
      const i = opened.indexOf(`${p.hostId}/${p.session.id}`)
      return i < 0 ? MANY : i
    }
    return places
      .sort((a, b) => at(a) - at(b) || movedAt(b.session) - movedAt(a.session))
      .slice(0, rows)
  }, [all, opened, rows])
}

// ---- what matches
export interface Found {
  /** Sessions and Bots' chats; `said` is the message that holds the words, for one whose name does not. */
  sessions: { place: Place; said?: string }[]
  bots: { hostId: string; bot: BotView }[]
  projects: { hostId: string; project: Project }[]
}
type Said = Record<string, ConversationHit[]>

/** Everything the lists and the computers' answers hold for the words, a name before what was said. */
export function find(words: string[], all: Record<string, Lists>, said: Said): Found {
  const found: Found = { sessions: [], bots: [], projects: [] }
  if (!words.length) return found
  const has = (text: string) => {
    const folded = foldText(text)
    return words.every((w) => folded.includes(w))
  }
  for (const [hostId, lists] of Object.entries(all)) {
    const lines = new Map((said[hostId] ?? []).map((hit) => [hit.sessionId, hit.snippet]))
    for (const session of listed(lists)) {
      const place = placeOf(hostId, lists, session)
      // A Bot is listed by itself; what was said to it is a hit of its own.
      const named = !place.bot && has(titleOf(place))
      const line = lines.get(session.id)
      if (named) found.sessions.push({ place })
      else if (line) found.sessions.push({ place, said: line })
    }
    for (const bot of lists.bots)
      if (has(bot.name) || has(bot.handle)) found.bots.push({ hostId, bot })
    for (const project of lists.projects)
      if (!project.archivedAt && has(project.name)) found.projects.push({ hostId, project })
  }
  found.sessions.sort(
    (a, b) => +!!a.said - +!!b.said || movedAt(b.place.session) - movedAt(a.place.session),
  )
  found.projects.sort((a, b) => b.project.lastOpenedAt - a.project.lastOpenedAt)
  return found
}

const PAUSE = 220
/** Searches the lists at once, and each computer's conversations once the typing pauses. */
export function useSearch(query: string) {
  const all = useLists()
  const { hosts, connections } = useHosts()
  const words = useMemo(() => queryWords(query), [query])
  const key = words.join(' ')
  const [said, setSaid] = useState<{ key: string; hits: Said }>({ key: '', hits: {} })
  const [asking, setAsking] = useState(false)
  const online = hosts
    .filter((h) => connections[h.id]?.state === 'online')
    .map((h) => h.id)
    .join()
  useEffect(() => {
    if (!longEnough(words) || !online) return setAsking(false)
    let stale = false
    setAsking(true)
    const timer = setTimeout(async () => {
      await Promise.all(
        online.split(',').map(async (hostId) => {
          const answer = await request<{ hits: ConversationHit[] }>(hostId, 'sessions.search', {
            query: key,
          }).catch(() => null)
          if (stale || !answer) return
          setSaid((was) => ({
            key,
            hits: { ...(was.key === key ? was.hits : {}), [hostId]: answer.hits },
          }))
        }),
      )
      if (!stale) setAsking(false)
    }, PAUSE)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [key, online])
  const found = useMemo(() => find(words, all, said.key === key ? said.hits : {}), [key, all, said])
  return {
    words,
    found,
    asking,
    /** Their conversations were not searched. */
    away: hosts.filter((h) => connections[h.id]?.state !== 'online').map(nameOf),
  }
}
