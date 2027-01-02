import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { create } from 'zustand'

export const TABS = ['home', 'library', 'computers'] as const
export type Tab = (typeof TABS)[number]

/** Which of the three pages is open, and which computer they show; null shows all. `computer` is the one its own tab shows. */
export const usePlace = create<{ tab: Tab; only: string | null; computer: string | null }>(() => ({
  tab: 'home',
  only: null,
  computer: null,
}))
export const setTab = (tab: Tab) => usePlace.setState({ tab })
export const setOnly = (only: string | null) => usePlace.setState({ only, computer: only })
export const setComputer = (computer: string) => usePlace.setState({ computer })

/** Where the bars stand: close to the system's own where those leave room, clear of them where not. */
export function useEdges() {
  const { top, bottom } = useSafeAreaInsets()
  const bar = top >= 50 ? top - 4 : top + 6
  // Three buttons of Android need their whole strip; a home indicator shares it.
  const dock = bottom >= 40 ? bottom + 6 : Math.max(bottom - 11, 12)
  // The message box is wider than the dock, so it lies a little closer to the edge.
  const rest = bottom >= 40 ? bottom + 6 : bottom > 0 ? Math.max(bottom - 14, 12) : 10
  return { bar, dock, rest, top: bar + 56, bottom: dock + 65 }
}
