import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useRef } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { KeyboardStickyView, useKeyboardState } from 'react-native-keyboard-controller'
import { create } from 'zustand'
import type { AgentId } from '@shared/agents'
import type { BotChatStart } from '@shared/bots'
import type { UserContent } from '@shared/thread'
import { openChats, seatOf } from '@/core/bots'
import type { Picks } from '@/core/models'
import { ask } from '@/core/net/ask'
import { nameOf, useHosts } from '@/core/net/hosts'
import { useHostLists } from '@/core/net/lists'
import { textOf } from '@/core/rows'
import { hueOf, mix } from '@/design/BotFace'
import { Icon } from '@/design/Icon'
import { RowPress, T, tick } from '@/design/parts'
import { Shade } from '@/design/Shade'
import { useTheme } from '@/design/theme'
import { t as say, type Text } from '@/i18n'
import type { Pages } from '../nav'
import { Nothing, Page } from '../Page'
import { useEdges } from '../place'
import { showAgentPanel } from '../session/AgentPanel'
import { Box, type BoxHandle } from '../session/Box'
import { pickMode, pickMore } from '../session/pickers'
import { Top } from '../Top'
import { showChats } from './Chats'
import { Hands } from './Hands'
import { BOT_HEAD, BotHead } from './Head'
import { useBot } from './parts'

/** What was picked for a chat that has not begun, by chat; the panel over the page reads it too. */
const usePicked = create<Record<string, { agentId: string; picks: Picks }>>(() => ({}))
const pick = (key: string, next: { agentId: string; picks: Picks }) =>
  usePicked.setState({ [key]: next })
function useSeat(hostId: string, botId: string, key: string) {
  const bot = useBot(hostId, botId)
  const lists = useHostLists(hostId)
  const picked = usePicked((s) => s[key])
  const agentId: string = picked?.agentId ?? bot?.agentId ?? ''
  return {
    hostId,
    agentId,
    options: bot ? seatOf(lists, bot, agentId, picked?.picks ?? {}) : [],
    running: false,
    picks: picked?.picks,
  }
}

const starters: Text[] = [
  'What can you do for me?',
  'Look over my projects and say what needs doing',
  'Remind me every morning of what is open',
]
/** A chat with a Bot before the first word in it. */
export function BotChat({ navigation, route }: NativeStackScreenProps<Pages, 'BotChat'>) {
  const { hostId, botId, chatId } = route.params
  const t = useTheme()
  const { bar, rest } = useEdges()
  const box = useRef<BoxHandle>(null)
  const bot = useBot(hostId, botId)
  const host = useHosts((s) => s.hosts.find((h) => h.id === hostId))
  const online = useHosts((s) => s.connections[hostId]?.state === 'online')
  const key = `${hostId}/${botId}/${chatId}`
  const { agentId, options, picks } = useSeat(hostId, botId, key)
  const typing = useKeyboardState((s) => s.isVisible)
  if (!bot)
    return (
      <Page title="Bot">
        <Nothing state="empty" words={say('This Bot is gone')} />
      </Page>
    )
  const mode = options.find((o) => o.category === 'mode')
  const set = (id: string, value: string | boolean) =>
    pick(key, { agentId, picks: { ...usePicked.getState()[key]?.picks, [id]: value } })
  const send = async (content: UserContent[]) => {
    const value = (category: string) => {
      const option = options.find((o) => o.category === category && o.type !== 'boolean')
      return option && picks && option.id in picks ? String(option.value) : undefined
    }
    const start: BotChatStart | undefined = picks && {
      agentId: agentId as AgentId,
      model: value('model'),
      effort: value('thought_level'),
      mode: value('mode'),
    }
    const said = { botId, text: textOf(content), content, start }
    const { sessionId } =
      chatId === 'main'
        ? await ask(hostId, 'bots.sendMain', said)
        : await ask(hostId, 'bots.sendChat', { ...said, chatId })
    navigation.replace('Session', { hostId, sessionId })
  }
  const first = openChats(bot).every((c) => !c.sessionId)
  const hue = hueOf(bot.avatar)
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingTop: bar + BOT_HEAD, paddingBottom: rest + 150 }}
      >
        <Hands hostId={hostId} botId={botId} />
        {first ? (
          <>
            <View
              style={[styles.bubble, { backgroundColor: mix(hue, t.dark ? 0.2 : 0.1, t.card) }]}
            >
              <T style={{ fontSize: 16, lineHeight: 23, color: t.ink }}>
                {say('I am {name}. {what}', {
                  name: bot.name,
                  what: bot.description || say('Give me something to do and I report back here.'),
                })}
              </T>
            </View>
            <View style={{ paddingTop: 10 }}>
              {starters.map((line) => (
                <RowPress
                  key={line}
                  onPress={() => {
                    tick()
                    box.current?.write([{ type: 'text', text: say(line) }])
                  }}
                  style={styles.line}
                >
                  <T lines={1} style={{ flex: 1, fontSize: 16, lineHeight: 22, color: t.ink }}>
                    {say(line)}
                  </T>
                  <Icon name="arrow-up-left-01" size={17} color={t.ink3} />
                </RowPress>
              ))}
            </View>
          </>
        ) : (
          <T style={[styles.anew, { color: t.ink3 }]}>
            {say('A chat about something else. What {name} remembers and may touch is as before.', {
              name: bot.name,
            })}
          </T>
        )}
      </ScrollView>
      <BotHead hostId={hostId} bot={bot} small={typing} />
      <Top
        left={[{ icon: 'back', name: 'Back', onPress: () => navigation.goBack() }]}
        right={[{ icon: 'bubble-chat', name: 'Chats', onPress: () => showChats(hostId, botId) }]}
      />
      <KeyboardStickyView style={styles.foot} offset={{ closed: -rest, opened: -8 }}>
        <Shade
          image={`linear-gradient(${t.bg}00, ${t.bg} 64px)`}
          style={[StyleSheet.absoluteFill, { top: -18, bottom: -rest }]}
        />
        {!online && (
          <T style={[styles.note, { color: t.warnInk }]}>
            {say('{name} is not connected', { name: nameOf(host) })}
          </T>
        )}
        <Box
          ref={box}
          draft={key}
          hostId={hostId}
          agentId={agentId}
          running={false}
          options={options}
          hint={say('Give {name} something to do', { name: bot.name })}
          onSend={send}
          onPlus={pickMore}
          onMode={() => mode && pickMode(mode, set)}
          onModel={() =>
            showAgentPanel(() => useSeat(hostId, botId, key), {
              set,
              choose: (id, chosen) => pick(key, { agentId: id, picks: chosen }),
            })
          }
        />
      </KeyboardStickyView>
    </View>
  )
}

const styles = StyleSheet.create({
  bubble: {
    alignSelf: 'flex-start',
    maxWidth: 318,
    marginHorizontal: 18,
    paddingVertical: 10,
    paddingHorizontal: 15,
    borderRadius: 20,
    borderBottomLeftRadius: 7,
    borderCurve: 'continuous',
  },
  line: {
    minHeight: 44,
    gap: 12,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
  },
  anew: {
    paddingHorizontal: 48,
    paddingTop: 8,
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'center',
  },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  note: { paddingHorizontal: 24, paddingBottom: 8, fontSize: 14, lineHeight: 20 },
})
