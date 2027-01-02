import { useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import type { BotChat, BotView } from '@shared/bots'
import { chatTitle, isMain, openChats } from '@/core/bots'
import { doing, outcome, placeOf, unread, active, waits } from '@/core/home'
import { ask } from '@/core/net/ask'
import { askOf, useAsks } from '@/core/net/asks'
import { useHostLists } from '@/core/net/lists'
import { Icon, type IconName } from '@/design/Icon'
import { Dot, Dots, RowPress, T, tick } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say } from '@/i18n'
import { when } from '@/i18n/time'
import { openBot } from '../nav'
import { Nothing } from '../Page'
import { askText, confirm, showMenu } from '../session/pickers'
import { useBot } from './parts'

/** The chats of a Bot: a new one, the main one, then the others. */
export const showChats = (hostId: string, botId: string, now?: string | null) =>
  showSheet((close) => <Chats {...{ hostId, botId, now, close }} />)

const fail = () => failed(say('That did not work'))
function Chats({
  hostId,
  botId,
  now,
  close,
}: {
  hostId: string
  botId: string
  /** The session of the chat that is open. */
  now?: string | null
  close: () => void
}) {
  const t = useTheme()
  const bot = useBot(hostId, botId)
  const [old, setOld] = useState(false)
  if (!bot) return null
  if (old) return <Old {...{ hostId, bot, close, back: () => setOld(false) }} />
  const archived = bot.chatPage?.archived.total ?? bot.chats?.filter((c) => c.archived).length ?? 0
  return (
    <>
      <SheetHead title={say('Chats with {name}', { name: bot.name })} close={close} />
      <View style={{ paddingBottom: 8 }}>
        {!bot.external && (
          <Line
            icon="plus"
            blue
            title={say('Start a new chat')}
            onPress={() => {
              close()
              void ask(hostId, 'bots.newChat', { botId }).then(
                (made) => openBot(hostId, made.bot, { chat: { id: made.chatId, sessionId: null } }),
                fail(),
              )
            }}
          />
        )}
        {openChats(bot).map((chat) => (
          <Chat
            key={chat.id}
            {...{ hostId, bot, chat, close }}
            on={!!chat.sessionId && chat.sessionId === now}
          />
        ))}
        {archived > 0 && (
          <Line
            icon="archive"
            title={say('Archived')}
            onPress={() => {
              tick()
              setOld(true)
            }}
          >
            <T style={{ fontSize: 14, color: t.ink3 }}>{archived}</T>
            <Icon name="chevron-right" size={16} color={t.ink3} />
          </Line>
        )}
      </View>
    </>
  )
}

const iconOf = (chat: BotChat): IconName =>
  chat.kind !== 'channel'
    ? 'bubble-chat'
    : chat.channel?.channelKey.includes('telegram')
      ? 'telegram'
      : chat.channel?.direct
        ? 'message-01'
        : 'user-group'
function Chat({
  hostId,
  bot,
  chat,
  on,
  close,
}: {
  hostId: string
  bot: BotView
  chat: BotChat
  on: boolean
  close: () => void
}) {
  const t = useTheme()
  const lists = useHostLists(hostId)
  const session = chat.sessionId ? lists.sessions[chat.sessionId] : undefined
  const asked = useAsks((s) => s[`${hostId}/${chat.sessionId}`]?.[0])
  const reply = bot.channelReplies?.some((r) => r.chatId === chat.id)
  const needs = reply || (!!session && waits(session))
  const title = chatTitle(bot, chat)
  const place = session && placeOf(hostId, lists, session)
  const note = reply
    ? say('A reply waits for your look before it goes out')
    : needs
      ? asked
        ? askOf(asked).text
        : say('It waits for you')
      : place && active(place.session)
        ? doing(place)
        : place?.session.lastTurn
          ? outcome(place)
          : session
            ? ''
            : say('Nothing said yet')
  const main = isMain(bot, chat)
  const more = () =>
    showMenu(title, [
      [
        ...(main
          ? []
          : [
              {
                icon: 'edit' as const,
                name: say('Rename'),
                onPress: () =>
                  askText(
                    say('Rename'),
                    title,
                    (name) =>
                      void ask(hostId, 'bots.renameChat', {
                        botId: bot.id,
                        chatId: chat.id,
                        title: name,
                      }).catch(fail()),
                  ),
              },
            ]),
        {
          icon: 'archive',
          name: say('Archive'),
          onPress: () =>
            void ask(hostId, 'bots.archiveChat', { botId: bot.id, chatId: chat.id }).then(
              () => toast(say('Archived')),
              fail(),
            ),
        },
      ],
      [remove(hostId, bot, chat)],
    ])
  return (
    <Line
      icon={iconOf(chat)}
      title={title}
      note={note}
      warm={needs}
      on={on}
      onLongPress={() => {
        close()
        setTimeout(more, 300)
      }}
      onPress={() => {
        close()
        if (!on) openBot(hostId, bot, { chat })
      }}
    >
      {needs ? (
        <Dot kind="waits" />
      ) : session && active(session) ? (
        <Dots />
      ) : (
        <>
          {!on && <T style={{ fontSize: 13, color: t.ink3 }}>{when(chat.updatedAt)}</T>}
          {session && unread(session) && <Dot />}
        </>
      )}
    </Line>
  )
}
const remove = (hostId: string, bot: BotView, chat: BotChat) => ({
  icon: 'delete-02' as const,
  name: say('Delete'),
  bad: true,
  onPress: () =>
    confirm(
      say('Delete this chat?'),
      say('What {name} remembers and the work it gave out stay.', { name: bot.name }),
      say('Delete'),
      () => void ask(hostId, 'bots.deleteChat', { botId: bot.id, chatId: chat.id }).catch(fail()),
    ),
})

/** Those put away, to read again or bring back. */
function Old({
  hostId,
  bot,
  back,
  close,
}: {
  hostId: string
  bot: BotView
  back: () => void
  close: () => void
}) {
  const [all, setAll] = useState<BotChat[]>()
  useState(
    () =>
      void ask(hostId, 'bots.chats', { botId: bot.id, archived: true, limit: 50 }).then(
        (found) => setAll(found.chats),
        // A computer from before the pages has them all with the Bot.
        () => setAll(bot.chats?.filter((c) => c.archived) ?? []),
      ),
  )
  const t = useTheme()
  return (
    <>
      <SheetHead title={say('Archived')} close={close} back={back} />
      <View style={{ paddingBottom: 8 }}>
        {!all ? (
          <Nothing state="reading" />
        ) : (
          all.map((chat) => (
            <Line
              key={chat.id}
              icon={iconOf(chat)}
              title={chatTitle(bot, chat)}
              onPress={() => {
                close()
                setTimeout(
                  () =>
                    showMenu(chatTitle(bot, chat), [
                      [
                        {
                          icon: 'eye',
                          name: say('Read'),
                          onPress: () => openBot(hostId, bot, { chat }),
                        },
                        {
                          icon: 'undo-02',
                          name: say('Bring back'),
                          onPress: () =>
                            void ask(hostId, 'bots.restoreChat', {
                              botId: bot.id,
                              chatId: chat.id,
                            }).catch(fail()),
                        },
                      ],
                      [remove(hostId, bot, chat)],
                    ]),
                  300,
                )
              }}
            >
              <T style={{ fontSize: 13, color: t.ink3 }}>{when(chat.updatedAt)}</T>
            </Line>
          ))
        )}
      </View>
    </>
  )
}

function Line({
  icon,
  title,
  note,
  warm,
  blue,
  on,
  children,
  onPress,
  onLongPress,
}: {
  icon: IconName
  title: string
  note?: string
  warm?: boolean
  blue?: boolean
  on?: boolean
  children?: ReactNode
  onPress: () => void
  onLongPress?: () => void
}) {
  const t = useTheme()
  return (
    <RowPress
      accessibilityState={{ selected: !!on }}
      onPress={onPress}
      onLongPress={onLongPress}
      style={[styles.line, on && [styles.on, { backgroundColor: t.sub }]]}
    >
      <View style={[styles.mark, { borderColor: t.line2, backgroundColor: t.card }]}>
        <Icon name={icon} size={19} color={blue ? t.blue : t.ink2} />
      </View>
      <View style={{ flex: 1 }}>
        <T lines={1} style={[styles.title, { color: blue ? t.blue : t.ink }]}>
          {title}
        </T>
        {!!note && (
          <T lines={1} style={{ fontSize: 13.5, lineHeight: 18, color: warm ? t.foxInk : t.ink2 }}>
            {note}
          </T>
        )}
      </View>
      <View style={styles.end}>{children}</View>
    </RowPress>
  )
}

const styles = StyleSheet.create({
  line: {
    minHeight: 58,
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
  },
  on: { marginHorizontal: 8, paddingHorizontal: 12, borderRadius: 18, borderCurve: 'continuous' },
  mark: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '500' },
  end: { gap: 6, flexDirection: 'row', alignItems: 'center' },
})
