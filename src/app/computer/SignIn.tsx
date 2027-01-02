import * as WebBrowser from 'expo-web-browser'
import * as Clipboard from 'expo-clipboard'
import { useEffect, useRef, useState } from 'react'
import { Linking, StyleSheet, TextInput, View } from 'react-native'
import type { AgentId } from '@shared/agents'
import { ask, onSaid } from '@/core/net/ask'
import { nameOf, useHosts } from '@/core/net/hosts'
import { useHostLists } from '@/core/net/lists'
import { Foot, Row } from '@/design/Group'
import { AgentMark, Big, Dots, T } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { plain, useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say } from '@/i18n'

/** Signs an agent in on its computer, with the page opened here. */
export const showSignIn = (hostId: string, agentId: AgentId) =>
  showSheet((close) => <SignIn hostId={hostId} agentId={agentId} close={close} />)

const open = (url: string) =>
  void WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url).catch(() => undefined))

type Step =
  | { at: 'ways' }
  | { at: 'page'; url?: string; /** It ends on a code. */ code?: boolean }
  | { at: 'key' }

function SignIn({
  hostId,
  agentId,
  close,
}: {
  hostId: string
  agentId: AgentId
  close: () => void
}) {
  const t = useTheme()
  const agent = useHostLists(hostId).agents.find((a) => a.id === agentId)
  const computer = nameOf(useHosts((s) => s.hosts.find((h) => h.id === hostId)))
  const [step, setStep] = useState<Step>({ at: 'ways' })
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  /** What is to be stopped on the computer when the drawer goes before it is through. */
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  if (!agent) return null
  const google = agentId.split('~', 1)[0] === 'antigravity'
  const methods = agent.authMethods ?? []
  const handed = methods.filter((m) => m.delegated && m.type !== 'terminal')
  const method = handed.find((m) => m.id.includes('device')) ?? handed[0]
  const command = methods.find((m) => m.type === 'terminal' && m.command)?.command

  const through = () => {
    stop.current = null
    toast(say('{name} is signed in', { name: agent.name }))
    close()
  }
  const back = (error: unknown) => {
    if (!stop.current) return
    stop.current = null
    setStep({ at: 'ways' })
    failed(say('Could not sign in'))(error)
  }
  const here = () => {
    setStep({ at: 'page', code: google })
    if (google) {
      stop.current = () => void ask(hostId, 'agents.cancelAgyLogin', { agentId }).catch(() => {})
      return void ask(hostId, 'agents.startAgyLogin', { agentId }).then(({ url }) => {
        setStep({ at: 'page', url, code: true })
        open(url)
      }, back)
    }
    const quiet = onSaid(hostId, 'agents.signInLink', (event) => {
      if (event.agentId !== agentId) return
      setStep({ at: 'page', url: event.url })
      open(event.url)
    })
    stop.current = () => {
      quiet()
      void ask(hostId, 'agents.cancelSignIn', { agentId }).catch(() => {})
    }
    void ask(hostId, 'agents.authenticate', { agentId, methodId: method!.id })
      .then(through, back)
      .finally(quiet)
  }
  const finish = () => {
    setBusy(true)
    const done =
      step.at === 'key'
        ? ask(hostId, 'agents.setApiKey', { agentId, key: typed.trim() })
        : ask(hostId, 'agents.finishAgyLogin', { agentId, code: typed.trim() })
    void done.then(through, failed(say('Could not sign in'))).finally(() => setBusy(false))
  }

  return (
    <>
      <SheetHead title={say('Sign in to {name}', { name: agent.harnessName })} close={close} />
      <View style={styles.top}>
        <View style={[styles.mark, { borderColor: t.line2, backgroundColor: t.card }]}>
          <AgentMark agentId={agentId} size={40} />
        </View>
        <T style={{ fontSize: 14, lineHeight: 20, textAlign: 'center', color: t.ink2 }}>
          {step.at === 'key'
            ? say('The key is kept on {computer}, not on this phone.', { computer })
            : step.at === 'page' && !step.url
              ? say('Waiting for the sign-in page')
              : step.at === 'page' && step.code
                ? say('Sign in on the page, then paste the code it ends on.')
                : step.at === 'page'
                  ? say(
                      'Sign in on the page. This closes by itself once {computer} has the account.',
                      { computer },
                    )
                  : say('The page opens on this phone. The account stays on {computer}.', {
                      computer,
                    })}
        </T>
      </View>
      {step.at === 'ways' ? (
        <View style={[styles.card, { backgroundColor: t.sub }]}>
          {(method || google) && (
            <Row first icon="phone" name={say('Sign in on this phone')} onPress={here} />
          )}
          {agent.apiKey && (
            <Row
              first={!method && !google}
              icon="key"
              name={say('Use an API key')}
              onPress={() => setStep({ at: 'key' })}
            />
          )}
          {command && (
            <Row
              first={!method && !google && !agent.apiKey}
              icon="copy"
              name={say('Copy the command')}
              note={command}
              plain
              onPress={() => {
                void Clipboard.setStringAsync(command)
                toast(say('Copied'))
                close()
              }}
            />
          )}
          {!method && !google && !agent.apiKey && !command && (
            <Row
              first
              icon="laptop"
              name={say('On the computer')}
              note={say('{name} signs in there, where it opens a browser.', {
                name: agent.harnessName,
              })}
            />
          )}
        </View>
      ) : step.at === 'page' && !step.url ? (
        <View style={styles.wait}>
          <Dots size={22} />
        </View>
      ) : (
        <View style={{ gap: 12, paddingHorizontal: 16, paddingBottom: 12 }}>
          {(step.at === 'key' || step.code) && (
            <TextInput
              autoFocus={step.at === 'key'}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={step.at === 'key'}
              value={typed}
              onChangeText={setTyped}
              placeholder={step.at === 'key' ? say('API key') : say('Code from the page')}
              placeholderTextColor={t.ink3}
              style={[plain, styles.field, { color: t.ink, backgroundColor: t.sub }]}
            />
          )}
          {step.at === 'page' && (
            <Big main={!step.code} name={say('Open the page')} onPress={() => open(step.url!)} />
          )}
          {(step.at === 'key' || step.code) && (
            <Big main off={busy || !typed.trim()} name={say('Sign in')} onPress={finish} />
          )}
        </View>
      )}
      {step.at === 'ways' && (
        <View style={{ paddingTop: 20 }}>
          <Foot>{say('This phone never keeps the accounts or keys of your agents.')}</Foot>
        </View>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  top: { gap: 14, paddingTop: 4, paddingHorizontal: 32, paddingBottom: 18, alignItems: 'center' },
  mark: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { marginHorizontal: 16, borderRadius: 20, borderCurve: 'continuous', overflow: 'hidden' },
  wait: { height: 90, alignItems: 'center', justifyContent: 'center' },
  field: { height: 50, paddingHorizontal: 16, borderRadius: 16, fontSize: 16 },
})
