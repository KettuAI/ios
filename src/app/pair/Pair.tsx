import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useEffect, type ReactNode } from 'react'
import { ActivityIndicator, Linking, Platform, ScrollView, StyleSheet, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { menuAgents } from '@/core/models'
import { signIn, useAccount } from '@/core/net/account'
import { deviceName } from '@/core/net/device'
import { nameOf, useHosts } from '@/core/net/hosts'
import { useHostLists } from '@/core/net/lists'
import { projectOf } from '@/core/home'
import { pairAgain, pairFrom, stopPairing, usePairing, type Why } from '@/core/pairing'
import { useBar } from '@/design/bar'
import { Icon, type IconName } from '@/design/Icon'
import { Big, Drawing, Heading, T } from '@/design/parts'
import { Sky, useSky } from '@/design/Sky'
import { useTheme } from '@/design/theme'
import { failed } from '@/design/Toast'
import { t as say, type Text } from '@/i18n'
import type { Pages } from '../nav'
import { setTab } from '../place'
import { Top } from '../Top'
import { Look } from './Look'

/** From the code on a computer to that computer being connected. */
export function Pair({ navigation, route }: NativeStackScreenProps<Pages, 'Pair'>) {
  const t = useTheme()
  const now = usePairing()
  const link = route.params?.link
  useEffect(() => {
    if (link) pairFrom(link)
  }, [link])
  useEffect(() => stopPairing, [])
  useBar(t.dark || now.at === 'look')
  const close = () => navigation.goBack()
  if (now.at === 'look') return <Look close={close} />
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {now.at === 'failed' ? (
        <Failed why={now.why} words={now.words} />
      ) : now.at === 'done' ? (
        <Done hostId={now.hostId} close={() => (setTab('home'), navigation.popToTop())} />
      ) : (
        <Confirm
          waiting={now.at === 'waiting'}
          code={now.at === 'waiting' ? now.code : undefined}
        />
      )}
      {now.at !== 'done' && <Top left={[{ icon: 'close', name: 'Close', onPress: close }]} />}
    </View>
  )
}

function Mark({ icon }: { icon: IconName }) {
  const t = useTheme()
  return (
    <View style={[styles.mark, { backgroundColor: t.card, borderColor: t.line2 }]}>
      <Icon name={icon} size={34} color={t.ink} />
    </View>
  )
}
/** Buttons at the bottom, the main one first. */
function Foot({ children }: { children: ReactNode }) {
  const { bottom } = useSafeAreaInsets()
  return <View style={[styles.foot, { paddingBottom: Math.max(bottom + 12, 20) }]}>{children}</View>
}

/** The six digits both show. Their places are there before the digits are, so nothing jumps. */
function Confirm({ waiting, code }: { waiting: boolean; code?: string }) {
  const t = useTheme()
  const digits = [...(code ?? '      ')]
  return (
    <>
      <ScrollView contentContainerStyle={styles.middle}>
        <Mark icon="computer" />
        <T style={[styles.title, { color: t.ink }]}>
          {say(waiting ? 'Confirm on your computer' : 'Connecting to your computer')}
        </T>
        {(!waiting || code) && (
          <View accessible accessibilityLabel={code} style={styles.code}>
            {digits.map((digit, i) => (
              <View key={i} style={[styles.digit, { backgroundColor: t.sub }]}>
                {digit !== ' ' && (
                  <Animated.View entering={FadeIn.duration(220).delay(i * 40)}>
                    <T style={[styles.number, { color: t.ink }]}>{digit}</T>
                  </Animated.View>
                )}
              </View>
            ))}
          </View>
        )}
        <T style={[styles.text, { color: t.ink2 }]}>
          {say(
            !waiting
              ? 'A code shows here and on the computer in a moment.'
              : code
                ? 'Only when the computer shows the same code, press “Add” there.'
                : 'Press “Add” there to let this phone in.',
          )}
        </T>
        <View style={styles.wait}>
          <ActivityIndicator size="small" color={t.ink3} />
          <T style={{ fontSize: 14, lineHeight: 20, color: t.ink3 }}>
            {waiting
              ? say('This phone shows there as {name}', { name: deviceName })
              : say('Connecting')}
          </T>
        </View>
      </ScrollView>
      <Foot>
        <Big name={say('Cancel')} onPress={stopPairing} />
      </Foot>
    </>
  )
}

interface Trouble {
  icon: IconName
  title: Text
  text: Text
  /** What helps, when it is not another code. */
  does?: 'again' | 'sign-in'
}
const expired: Trouble = {
  icon: 'clock',
  title: 'This code no longer works',
  text: 'Codes last 5 minutes and work for one device. Show a new one on the computer.',
}
const away: Trouble = {
  icon: 'wifi-off-01',
  title: 'Couldn’t reach the computer',
  text: 'Check that both are on the same network, that remote access is on there, and that Kettu may use the local network on this phone.',
  does: 'again',
}
const troubles: Partial<Record<Why, Trouble>> = {
  void: expired,
  rejected: {
    icon: 'close',
    title: 'The computer didn’t add this phone',
    text: 'Someone pressed “Reject” there, or nobody answered within 2 minutes.',
  },
  signed_out: {
    icon: 'user',
    title: 'Sign in to Kettu first',
    text: 'The computer is not on this network. Signed in to the account it uses, this phone reaches it from anywhere.',
    does: 'sign-in',
  },
  wrong_account: {
    icon: 'user',
    title: 'The computer uses another Kettu account',
    text: 'The relay connects the two only while both are signed in to the same account.',
    does: 'sign-in',
  },
  other_account: {
    icon: 'user',
    title: 'The computer uses another Kettu account',
    text: 'Sign in with that account to use it.',
    does: 'sign-in',
  },
  host_offline: {
    icon: 'wifi-off-01',
    title: 'The computer is offline',
    text: 'Check that it is awake and that remote access is on in its Kettu.',
    does: 'again',
  },
  update_client: {
    icon: 'download',
    title: 'This app is too old for it',
    text: 'Update Kettu on this phone, then scan the code again.',
  },
  update_host: {
    icon: 'download',
    title: 'Update Kettu on the computer',
    text: 'It is too old for this app. Then show a new code there.',
  },
  too_often: {
    icon: 'clock',
    title: 'Too many tries',
    text: 'Wait a few minutes before the next code, or scan it instead.',
  },
  offline: {
    icon: 'wifi-off-01',
    title: 'The code could not be looked up',
    text: 'Check that this phone is online, or scan the code instead.',
  },
}
function Failed({ why, words }: { why: Why; words?: string }) {
  const t = useTheme()
  const busy = useAccount((s) => s.busy)
  const { icon, title, text, does } = troubles[why] ?? away
  const signs = async () => {
    await signIn()
    if (useAccount.getState().profile) pairAgain()
  }
  return (
    <>
      <ScrollView contentContainerStyle={styles.middle}>
        <Mark icon={icon} />
        <T style={[styles.title, { color: t.ink }]}>
          {say(why === 'broke' ? 'It did not work' : title)}
        </T>
        <T selectable style={[styles.text, { color: t.ink2 }]}>
          {why === 'broke' ? (words ?? '') : say(text)}
        </T>
      </ScrollView>
      <Foot>
        {does === 'sign-in' && (
          <Big
            main
            off={busy}
            name={say('Sign in')}
            onPress={() => void signs().catch(failed(say('Sign in')))}
          />
        )}
        {does === 'again' && <Big main name={say('Try again')} onPress={pairAgain} />}
        {does === 'again' && Platform.OS === 'ios' && why !== 'host_offline' && (
          <Big name={say('Open Settings')} onPress={() => void Linking.openSettings()} />
        )}
        <Big main={!does} name={say('Use another code')} onPress={stopPairing} />
      </Foot>
    </>
  )
}

const ROWS = 3
/** What there is on the computer that was just added. */
function Done({ hostId, close }: { hostId: string; close: () => void }) {
  const t = useTheme()
  const sky = useSky()
  const host = useHosts((s) => s.hosts.find((h) => h.id === hostId))
  const lists = useHostLists(hostId)
  const agents = menuAgents(lists.agents).length
  const counts = new Map<string, number>()
  for (const session of Object.values(lists.sessions)) {
    const project = projectOf(lists, session)
    if (project && session.origin !== 'subagent')
      counts.set(project.path, (counts.get(project.path) ?? 0) + 1)
  }
  const projects = [...lists.projects]
    .sort((a, b) => (counts.get(b.path) ?? 0) - (counts.get(a.path) ?? 0))
    .slice(0, ROWS)
  return (
    <>
      <ScrollView>
        <Sky>
          <View style={[styles.done, { top: sky * 0.375 }]}>
            <Icon name="check" size={46} color="#22a06b" />
          </View>
        </Sky>
        <Animated.View entering={FadeIn.duration(260)} style={styles.found}>
          <Heading>{say('{name} is connected', { name: nameOf(host) })}</Heading>
          <T style={[styles.text, { color: t.ink2 }]}>
            {lists.loaded
              ? say('{projects|project|projects} and {agents|agent|agents} found.', {
                  projects: lists.projects.length,
                  agents,
                })
              : say('Looking at what is on it')}
          </T>
          {projects.length > 0 && (
            <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line2 }]}>
              {projects.map((project, i) => (
                <View key={project.path} style={styles.row}>
                  {i > 0 && <View style={[styles.rule, { backgroundColor: t.line }]} />}
                  <Drawing
                    name={project.repositories?.length ? 'repository' : 'folder'}
                    size={22}
                  />
                  <T lines={1} style={{ flex: 1, fontSize: 16, lineHeight: 22, color: t.ink }}>
                    {project.name}
                  </T>
                  <T style={{ fontSize: 14, lineHeight: 20, color: t.ink3 }}>
                    {say('{n|session|sessions}', { n: counts.get(project.path) ?? 0 })}
                  </T>
                </View>
              ))}
            </View>
          )}
        </Animated.View>
      </ScrollView>
      <Foot>
        <Big main name={say('Start')} onPress={close} />
      </Foot>
    </>
  )
}

const styles = StyleSheet.create({
  middle: {
    flexGrow: 1,
    paddingTop: 110,
    paddingHorizontal: 30,
    paddingBottom: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: {
    width: 76,
    height: 76,
    marginBottom: 20,
    borderRadius: 38,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 25, lineHeight: 33, fontWeight: '700', textAlign: 'center' },
  text: { marginTop: 8, fontSize: 16, lineHeight: 24, textAlign: 'center' },
  code: { flexDirection: 'row', gap: 9, marginTop: 22, marginBottom: 10 },
  digit: {
    flexShrink: 1,
    width: 46,
    height: 58,
    borderRadius: 14,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: { fontSize: 29, lineHeight: 36, fontWeight: '600', fontVariant: ['tabular-nums'] },
  wait: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 20 },
  foot: { gap: 10, paddingHorizontal: 20, paddingTop: 10 },
  done: {
    position: 'absolute',
    alignSelf: 'center',
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: '#ffffff',
    boxShadow: '0 14px 34px rgba(60,120,90,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  found: { paddingTop: 16, paddingHorizontal: 24, paddingBottom: 16 },
  card: {
    marginTop: 18,
    borderRadius: 22,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    minHeight: 50,
    gap: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
  rule: { position: 'absolute', left: 50, right: 0, top: 0, height: StyleSheet.hairlineWidth },
})
