import AsyncStorage from '@react-native-async-storage/async-storage'
import { Appearance as System } from 'react-native'
import { create } from 'zustand'
import type { Appearance } from '@/design/theme'

interface Prefs {
  appearance: Appearance
  meter: boolean
  /** Allowances show what is left of them, not what is used. */
  left: boolean
  folded: Record<string, boolean>
  /** Projects whose next session starts in a worktree of its own, or not, by computer and folder. */
  apart: Record<string, boolean | undefined>
  artifacts: { sort: 'opened' | 'updated' | 'name'; byProject: boolean }
  /** When an artifact was last opened here, by computer and id. */
  opened: Record<string, number>
  /** The pages that are laid out as on a computer, by computer and id. */
  wide: Record<string, boolean | undefined>
}
const KEY = 'kettu.prefs'
export const usePrefs = create<Prefs>(() => ({
  appearance: 'system',
  meter: false,
  left: false,
  folded: {},
  apart: {},
  artifacts: { sort: 'opened', byProject: false },
  opened: {},
  wide: {},
}))
const apply = (a: Appearance) => System.setColorScheme(a === 'system' ? 'unspecified' : a)
export function setPrefs(next: Partial<Prefs>): void {
  usePrefs.setState(next)
  if (next.appearance) apply(next.appearance)
  void AsyncStorage.setItem(KEY, JSON.stringify(usePrefs.getState()))
}
export async function loadPrefs(): Promise<void> {
  const text = await AsyncStorage.getItem(KEY).catch(() => null)
  if (!text) return
  usePrefs.setState(JSON.parse(text) as Partial<Prefs>)
  apply(usePrefs.getState().appearance)
}
