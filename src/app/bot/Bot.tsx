import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useNavigation } from '@react-navigation/native'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { AgentId } from '@shared/agents'
import { DEFAULT_BOT_NOTIFY, type BotGrant, type BotNotify, type BotView } from '@shared/bots'
import {
  chatTitle,
  levels,
  onHand,
  openChats,
  placesOf,
  samePlace,
  seatOf,
  serversOf,
} from '@/core/bots'
import { useOnline } from '@/core/computer'
import { agentName } from '@/core/handover'
import { chosen } from '@/core/options'
import { ask, useRead } from '@/core/net/ask'
import { nameOf, useHosts } from '@/core/net/hosts'
import { listsOf, useHostLists } from '@/core/net/lists'
import { BotFace, hueOf } from '@/design/BotFace'
import { GlassSource } from '@/design/Glass'
import { Cap, Card, Row } from '@/design/Group'
import { Icon, type IconName } from '@/design/Icon'
import { AgentMark, Dot, Press, SystemMark, T } from '@/design/parts'
import { Shade } from '@/design/Shade'
import { SheetHead, showSheet } from '@/design/Sheet'
import { useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say, type Text } from '@/i18n'
import { navigation, openBot, type Pages } from '../nav'
import { Nothing, Page, Titles } from '../Page'
import { useEdges } from '../place'
import { showAgentPanel } from '../session/AgentPanel'
import { askText, confirm, showMenu, Switch } from '../session/pickers'
import { Head, Top } from '../Top'
import { addPlaces } from './Places'
import { changeBot, useBot, pickLevel, PlaceMark, placeName, save, withLevel } from './parts'

const fail = () => failed(say('That did not work'))
/** Who a Bot is, what it may touch, who can reach it and how it runs. */
export function Bot({ route }: NativeStackScreenProps<Pages, 'Bot'>) {
  const { hostId, botId } = route.params
  const t = useTheme()
  const { bar } = useEdges()
  const { bottom } = useSafeAreaInsets()
  const back = useNavigation()
  const bot = useBot(hostId, botId)
  const online = useOnline(hostId)
  const [named, setNamed] = useState(false)
  if (!bot)
    return (
      <Page title="Bot">
        <Nothing state="empty" words={say('This Bot is gone')} />
      </Page>
    )
  const more = () =>
    showMenu(bot.name, [
      [
        {
          icon: 'edit',
          name: say('Rename'),
          onPress: () => askText(say('Rename'), bot.name, (name) => save(hostId, botId, { name })),
        },
        {
          icon: 'note-01',
          name: say('Say what it looks after'),
          onPress: () =>
            askText(say('What it looks after'), bot.description, (description) =>
              save(hostId, botId, { description }),
            ),
        },
      ],
    ])
  return (
    <View style={{ flex: 1, backgroundColor: t.page }}>
      <GlassSource>
        <Shade
          image={`radial-gradient(70% 80% at 50% 10%, ${hueOf(bot.avatar)}29, ${hueOf(bot.avatar)}00)`}
          style={styles.glow}
        />
        <ScrollView
          scrollEventThrottle={32}
          onScroll={(e) => setNamed(e.nativeEvent.contentOffset.y > 90)}
          contentContainerStyle={{ paddingTop: bar, paddingBottom: bottom + 20 }}
        >
          <View style={styles.who}>
            <BotFace hostId={hostId} bot={bot} size={88} />
            <T
              lines={1}
              style={{
                marginTop: 8,
                fontSize: 22,
                lineHeight: 30,
                fontWeight: '600',
                color: t.ink,
              }}
            >
              {bot.name}
            </T>
            {!!bot.description && (
              <T style={[styles.about, { color: t.ink2 }]}>{bot.description}</T>
            )}
          </View>
          <Inside {...{ hostId, bot, online }} />
        </ScrollView>
        {named && <Head ground="page" />}
      </GlassSource>
      <Top
        left={[{ icon: 'back', name: 'Back', onPress: () => back.goBack() }]}
        title={named ? <Titles title={bot.name} /> : undefined}
        right={online ? [{ icon: 'more', name: 'More', onPress: more }] : undefined}
      />
    </View>
  )
}

const notices: [keyof BotNotify, Text][] = [
  ['waiting', 'When it waits for you'],
  ['done', 'When something is done'],
  ['failed', 'When something went wrong'],
]
function Inside({ hostId, bot, online }: { hostId: string; bot: BotView; online: boolean }) {
  const t = useTheme()
  const botId = bot.id
  const lists = useHostLists(hostId)
  const host = useHosts((s) => s.hosts.find((h) => h.id === hostId))
  const space = useRead(hostId, 'bots.spaceList', { botId }).data
  const routines = useRead(hostId, 'routines.list', undefined, [
    'routine.changed',
    'routine.removed',
  ]).data
  const files = space && [space.notes, space.inbox, space.temp].flat().length
  const runs = routines?.routines.filter((r) => r.botId === botId).length
  const places = placesOf(bot)
  const servers = serversOf(bot)
  const channels = openChats(bot).filter((c) => c.kind === 'channel')
  const hooks = bot.webhooks ?? []
  const hands = onHand(lists, botId)
  const all = lists.work.filter((w) => w.botId === botId && !w.supersededBy).length
  const config = seatOf(lists, bot, bot.agentId, {})
  const model = config.find((o) => o.category === 'model' && o.type !== 'boolean')
  const notify = bot.notify ?? DEFAULT_BOT_NOTIFY
  const on = notices.filter(([key]) => notify[key]).length
  const grants = (next: BotGrant[]) => save(hostId, botId, { grants: next })
  const may = (act: () => void) => (online ? act : undefined)
  return (
    <>
      <View style={styles.tiles}>
        <Tile
          icon="memory"
          count={bot.memoryCount}
          name={say('Remembered')}
          onPress={() => navigation.navigate('BotMemory', { hostId, botId })}
        />
        <Tile
          icon="folder"
          count={files}
          name={say('Files')}
          onPress={() => navigation.navigate('BotFiles', { hostId, botId })}
        />
        <Tile icon="routines" count={runs} name={say('Routines')} />
      </View>

      <Cap>{say('What it may touch')}</Cap>
      <Card>
        {places.map((grant, i) => (
          <Row
            key={`${grant.kind}/${grant.hostId}/${'path' in grant ? grant.path : ''}`}
            first={!i}
            icon={<PlaceMark hostId={hostId} grant={grant} />}
            name={placeName(grant)}
            value={say(levels[grant.level].name)}
            onPress={may(() =>
              pickLevel(grant, (level) => grants(withLevel(bot.grants, grant, level))),
            )}
          />
        ))}
        {servers.map((grant, i) => (
          <Row
            key={grant.serverId}
            first={!places.length && !i}
            icon="server-stack-01"
            name={grant.name ?? say('SSH server')}
            value={say('Runs commands')}
            onPress={may(() =>
              confirm(
                say('Take {server} off the list?', { server: grant.name ?? '' }),
                say('{name} can not sign in there any more.', { name: bot.name }),
                say('Remove'),
                () => grants(bot.grants.filter((g) => !samePlace(g, grant))),
              ),
            )}
          />
        ))}
        {online ? (
          <Row
            first={!places.length && !servers.length}
            plain
            kind="blue"
            icon="plus"
            name={say('Add a project or server')}
            onPress={() =>
              addPlaces(hostId, bot.name, bot.grants, (next) => grants([...bot.grants, ...next]))
            }
          />
        ) : (
          !places.length && !servers.length && <Row first name={say('Nothing yet')} />
        )}
      </Card>

      <Cap>{say('Who can reach it')}</Cap>
      <Card>
        <Row first icon="user" name={say('You')} value={say('Any time')} />
        {channels.map((chat) => (
          <Row
            key={chat.id}
            icon={
              chat.channel?.channelKey.includes('telegram')
                ? 'telegram'
                : chat.channel?.direct
                  ? 'message-01'
                  : 'user-group'
            }
            name={chatTitle(bot, chat)}
            value={levelOfEntry(bot, chat.channel?.channelKey)}
            onPress={() => openBot(hostId, bot, { chat })}
          />
        ))}
        <Row
          icon="webhook"
          name="Webhooks"
          value={hooks.length ? String(hooks.length) : say('None')}
          onPress={() => navigation.navigate('BotHooks', { hostId, botId })}
        />
      </Card>
      <Card>
        <Row
          first
          icon="check-list"
          name={say('What it worked on')}
          value={
            <View style={styles.value}>
              {hands.some((w) => w.status === 'waiting_user') && <Dot kind="waits" />}
              <T style={{ fontSize: 15, lineHeight: 20, color: t.ink3 }}>{all || say('None')}</T>
            </View>
          }
          onPress={() => navigation.navigate('BotWork', { hostId, botId })}
        />
      </Card>

      <Cap>{say('How it runs')}</Cap>
      <Card>
        {!bot.external && (
          <Row
            first
            icon={<AgentMark agentId={bot.agentId} size={21} />}
            name={say('Agent')}
            value={chosen(model) ?? agentName(hostId, bot.agentId)}
            onPress={may(() => pickAgent(hostId, bot))}
          />
        )}
        <Row
          first={!!bot.external}
          icon={<SystemMark platform={host?.platform ?? ''} size={20} color={t.ink2} />}
          name={say('Lives on')}
          value={nameOf(host)}
        />
        <Row
          icon="bell"
          name={say('Notifications')}
          value={on ? (on === notices.length ? say('On') : say('{n} on', { n: on })) : say('Off')}
          onPress={may(() => showNotices(hostId, botId))}
        />
      </Card>

      {online && (
        <Card>
          <Row
            first
            plain
            icon={bot.paused ? 'play' : 'pause'}
            name={bot.paused ? say('Let it work again') : say('Give it a rest')}
            note={bot.paused ? undefined : say('It takes nothing new and finishes what it has')}
            onPress={() =>
              void ask(hostId, 'bots.setPaused', { botId, paused: !bot.paused }).catch(fail())
            }
          />
          <Row
            plain
            kind="bad"
            icon="delete-02"
            name={say('Delete {name}', { name: bot.name })}
            onPress={() =>
              confirm(
                say('Delete {name}?', { name: bot.name }),
                say(
                  'Its chats, memory and files go for good. What it did in your projects stays there.',
                ),
                say('Delete'),
                () =>
                  void ask(hostId, 'bots.delete', { botId }).then(() => {
                    navigation.reset({ index: 0, routes: [{ name: 'Root' }] })
                    toast(say('Deleted'))
                  }, fail()),
              )
            }
          />
        </Card>
      )}
    </>
  )
}
/** Replies to people go out after the user's look, or at once. */
const levelOfEntry = (bot: BotView, key?: string) => {
  const entry = key ? bot.channels?.[key] : undefined
  return entry?.replyMode === 'auto' ? say('Any time') : say('You see replies first')
}

function Tile({
  icon,
  count,
  name,
  onPress,
}: {
  icon: IconName
  count?: number
  name: string
  onPress?: () => void
}) {
  const t = useTheme()
  return (
    <Press
      disabled={!onPress}
      hold={{ flex: 1 }}
      onPress={onPress}
      style={[styles.tile, { backgroundColor: t.card, borderColor: t.line }]}
    >
      <Icon name={icon} size={21} color={t.ink2} />
      <T style={[styles.count, { color: t.ink }]}>{count ?? '–'}</T>
      <T lines={1} style={{ fontSize: 13, lineHeight: 18, color: t.ink2 }}>
        {name}
      </T>
    </Press>
  )
}

/** The agent and model its new chats and work start with; each pick is kept at once. */
function pickAgent(hostId: string, bot: BotView): void {
  const useSeat = () => {
    const lists = useHostLists(hostId)
    const now = lists.bots.find((b) => b.id === bot.id) ?? bot
    return {
      hostId,
      agentId: now.agentId,
      options: seatOf(lists, now, now.agentId, {}).filter((o) => o.category !== 'mode'),
      running: false,
    }
  }
  const put = (agentId: string, picks: Record<string, string | boolean>, fresh: boolean) => {
    const config = seatOf(lists(), bot, agentId, picks)
    const value = (category: string) => {
      const option = config.find((o) => o.category === category && o.type !== 'boolean')
      return option && option.id in picks ? String(picks[option.id]) : fresh ? null : undefined
    }
    void changeBot(hostId, bot.id, {
      agentId: agentId as AgentId,
      model: value('model'),
      effort: value('thought_level'),
    }).catch(fail())
  }
  const lists = () => listsOf(hostId)
  showAgentPanel(useSeat, {
    set: (id, value) => {
      const now = lists().bots.find((b) => b.id === bot.id) ?? bot
      put(now.agentId, { [id]: value }, false)
    },
    choose: (agentId, picks) => put(agentId, picks, true),
  })
}

const showNotices = (hostId: string, botId: string) =>
  showSheet((close) => <Notices {...{ hostId, botId, close }} />)
function Notices({ hostId, botId, close }: { hostId: string; botId: string; close: () => void }) {
  const t = useTheme()
  const bot = useBot(hostId, botId)
  if (!bot) return null
  const notify = bot.notify ?? DEFAULT_BOT_NOTIFY
  return (
    <>
      <SheetHead title={say('When it may ring')} close={close} />
      <Card style={{ backgroundColor: t.sub, borderWidth: 0, marginBottom: 8 }}>
        {notices.map(([key, name], i) => (
          <Row
            key={key}
            first={!i}
            name={say(name)}
            end={
              <Switch
                on={notify[key]}
                label={say(name)}
                onChange={(value) => save(hostId, botId, { notify: { [key]: value } })}
              />
            }
          />
        ))}
      </Card>
    </>
  )
}

const styles = StyleSheet.create({
  glow: { position: 'absolute', left: 0, right: 0, top: 0, height: 260 },
  who: { alignItems: 'center', paddingHorizontal: 40, paddingBottom: 18 },
  about: { marginTop: 2, fontSize: 14.5, lineHeight: 21, textAlign: 'center' },
  tiles: { gap: 10, paddingHorizontal: 16, paddingBottom: 20, flexDirection: 'row' },
  tile: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  count: {
    marginTop: 8,
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  value: { gap: 7, flexDirection: 'row', alignItems: 'center' },
})
