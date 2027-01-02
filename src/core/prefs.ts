import AsyncStorage from '@react-native-async-storage/async-storage'
import { Appearance as System } from 'react-native'
import { create } from 'zustand'
import type { Appearance } from '@/design/theme'

interface Prefs {
  appearance: Appearance
  meter: boolean
  folded: Record<string, boolean>
}
const KEY = 'kettu.prefs'
export const usePrefs = create<Prefs>(() => ({ appearance: 'system', meter: false, folded: {} }))
const apply = (a: Appearance) => System.setColorScheme(a === 'system' ? 'unspecified' : a)
export function setPrefs(next: Partial<Prefs>): void {
  usePrefs.setState(next)
  if (next.appearance) apply(next.appearance)
  void AsyncStorage.setItem(KEY, JSON.stringify(usePrefs.getState()))
}
export async function loadPrefs(): Promise<void> {
  const text = await AsyncStorage.getItem(KEY).catch(() => null)
  if (!text) return
  usePrefs.setState(JSON.parse(text) as Prefs)
  apply(usePrefs.getState().appearance)
}
