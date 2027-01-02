import { parseNavigationDeepLink } from '@shared/deep-links'
import { Linking } from 'react-native'
import { useHosts } from '@/core/net/hosts'
import { navigation, openSession } from './nav'

/** Opens what a link in a text leads to. One of Kettu's own is looked for on the text's computer. */
export function openLink(url: string, hostId: string): void {
  if (/^(https?|mailto):/i.test(url)) return void Linking.openURL(url).catch(() => undefined)
  if (!/^kettu:/i.test(url)) return
  const link = parseNavigationDeepLink(url)
  if (!link.ok) return
  const { target } = link
  // A computer calls itself by a name of its own, which the phone does not know.
  const named = 'hostId' in target && useHosts.getState().hosts.find((h) => h.id === target.hostId)
  const at = named ? named.id : hostId
  if (!at) return
  if (target.kind === 'session') openSession(at, target.sessionId)
  else if (target.kind === 'artifact')
    navigation.navigate('Artifact', { hostId: at, id: target.artifactId })
}
