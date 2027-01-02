import { createContext, useContext, useSyncExternalStore } from 'react'

/** Where a row is, for what it opens and what it asks the computer. */
export interface Around {
  hostId: string
  sessionId: string
  /** The folder it works in, which paths are told from. */
  project?: string
  /** Something answers what the user does here; not in a copy to look at. */
  live: boolean
  /** The color of the Bot whose chat it is, which its replies are drawn in. */
  hue?: string
}
export const AroundContext = createContext<Around>({ hostId: '', sessionId: '', live: false })
export const useAround = () => useContext(AroundContext)

/** What the reader opened, kept by row, so one that is drawn again is as it was left. */
const opened = new Set<string>()
const listeners = new Map<string, Set<() => void>>()
/** Told before a row opens or closes, so a list at its end stays where it is instead of following. */
export const beforeToggle = new Set<() => void>()
export function useOpen(key: string): [boolean, () => void] {
  const open = useSyncExternalStore(
    (listener) => {
      const all = listeners.get(key) ?? new Set()
      listeners.set(key, all.add(listener))
      return () => all.delete(listener)
    },
    () => opened.has(key),
  )
  return [
    open,
    () => {
      beforeToggle.forEach((l) => l())
      if (!opened.delete(key)) opened.add(key)
      listeners.get(key)?.forEach((l) => l())
    },
  ]
}
