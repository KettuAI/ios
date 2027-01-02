import { createNavigationContainerRef, type NavigationState } from '@react-navigation/native'

/** Every page that lies over the three at the root. `still` opens one without the slide, from the panel. */
export type Pages = {
  Root: undefined
  Session: { hostId: string; sessionId: string; still?: boolean }
  Requests: { hostId: string; sessionId: string }
  Search: undefined
  /** Where the session is to work, when that is known, and what it is to start with. */
  New: { hostId?: string; project?: string | null; text?: string } | undefined
  Pair: { link?: string } | undefined
  Check: undefined
}
export type PageName = keyof Pages
export const navigation = createNavigationContainerRef<Pages>()

/** From the panel a page lies right over the root, whatever was open before. */
export function openOver(page: 'Session', params: Pages['Session']): void {
  navigation.reset({
    index: 1,
    routes: [{ name: 'Root' }, { name: page, params: { ...params, still: true } }],
  } as unknown as NavigationState)
}
export const openSession = (hostId: string, sessionId: string) =>
  navigation.navigate('Session', { hostId, sessionId })
/** Where the side panel can be pulled out from: the root, and the pages it leads to. */
export const reaches = (page: PageName | undefined) => page === 'Root' || page === 'Session'
