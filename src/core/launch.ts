import { Platform, Settings } from 'react-native'
import { native } from './net/native'

/** What HarmonyOS hands to the first view, since an app cannot ask for it later. */
export interface Launch {
  /** Names with their values, such as `demo,show=panel`. */
  launched?: string
}
/** What a test run started the app with, such as `-check yes`; null in every other start. */
export const launched = (name: string, given?: Launch): string | null => {
  const all = new Map(given?.launched?.split(',').map((a) => a.split('=') as [string, string]))
  if (all.has(name)) return all.get(name) ?? 'yes'
  return Platform.OS === 'ios' ? (Settings.get(name) ?? null) : (native?.launched?.(name) ?? null)
}
