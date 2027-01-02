import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'

const DRAFTS = 'kettu.drafts'
const SAID = 'kettu.said'
/** Under this name stands what is being written for a session that does not exist yet. */
export const NEW = 'new'
const drafts = new Map<string, string>()
let timer: ReturnType<typeof setTimeout> | undefined

/** What was being written here when the page was left. */
export const draftOf = (key: string) => drafts.get(key) ?? ''
export function keepDraft(key: string, text: string): void {
  if (text === draftOf(key)) return
  if (text.trim()) drafts.set(key, text)
  else drafts.delete(key)
  clearTimeout(timer)
  timer = setTimeout(
    () => void AsyncStorage.setItem(DRAFTS, JSON.stringify([...drafts].slice(-60))),
    600,
  )
}

const MANY = 12
/** What sessions were started with from this phone, the latest first. */
export const useSaid = create<{ said: string[] }>(() => ({ said: [] }))
export function keepSaid(text: string): void {
  const line = text.trim()
  if (!line) return
  const said = [line, ...useSaid.getState().said.filter((s) => s !== line)].slice(0, MANY)
  useSaid.setState({ said })
  void AsyncStorage.setItem(SAID, JSON.stringify(said))
}

export async function loadDrafts(): Promise<void> {
  const read = async <T>(key: string, take: (kept: T) => void) => {
    const text = await AsyncStorage.getItem(key).catch(() => null)
    if (text) take(JSON.parse(text) as T)
  }
  await Promise.all([
    read<[string, string][]>(DRAFTS, (kept) => kept.forEach(([k, v]) => drafts.set(k, v))),
    read<string[]>(SAID, (said) => useSaid.setState({ said })),
  ])
}
