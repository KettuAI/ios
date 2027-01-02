import { memo, useMemo, useRef, useState, type ReactNode } from 'react'
import { Image } from 'expo-image'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import type { SessionSummary } from '@shared/agent-host'
import type { BotView } from '@shared/bots'
import { active, homeOf, movedAt, unread, waits } from '@/core/home'
import { useAccount } from '@/core/net/account'
import { nameOf, useHosts, type Host } from '@/core/net/hosts'
import { useLists, type Lists } from '@/core/net/lists'
import { setPrefs, usePrefs } from '@/core/prefs'
import { botLine, groupsOf, startsOpen, type Folder } from '@/core/sidebar'
import { Blur, blurs } from '@/design/Blur'
import { BotFace } from '@/design/BotFace'
import { Faded } from '@/design/Faded'
import { Fold } from '@/design/Fold'
import { Icon, type IconName } from '@/design/Icon'
import { AgentMark, Dot, Dots, Drawing, RowPress, SystemMark, T, tick } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say, type Text } from '@/i18n'
import { when } from '@/i18n/time'
import { navigation, openBot, openOver } from './nav'
import { setOnly, setTab, useEdges, usePlace, type Tab } from './place'
import { out, pull, Push, usePull } from './pull'

const LIST = 346
const go = (hostId: string, session: string) => {
  openOver('Session', { hostId, sessionId: session })
  pull(false)
}

/** The side panel: the three pages, every Bot, and each computer's projects with their sessions. */
export function Panel() {
  const t = useTheme()
  const live = usePull((s) => s.live)
  // The page goes out of focus first, then the panel comes in, so two texts never lie on each other.
  const blurred = useDerivedValue(() => 1 - (1 - out.value) ** 2.1)
  const far = useAnimatedStyle(() => ({ opacity: out.value ** 1.7 }))
  const near = useAnimatedStyle(() => {
    const at = Math.max(0, Math.min(1, (out.value - 0.12) / 0.7))
    return {
      opacity: at * at * (3 - 2 * at),
      transform: [{ translateX: (out.value - 1) * 54 }],
    }
  })
  return (
    <Push>
      <Blur amount={blurred} />
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          blurs
            ? {
                experimental_backgroundImage: `linear-gradient(90deg, ${t.panel}, ${t.panelFar} 88%)`,
              }
            : { backgroundColor: t.page },
          far,
        ]}
      />
      <Pressable
        accessibilityLabel={say('Close')}
        style={StyleSheet.absoluteFill}
        onPress={() => pull(false)}
      />
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, near]}>
        <Content live={live} />
      </Animated.View>
    </Push>
  )
}

/** While the panel is away it keeps what it last showed, so a busy computer costs it nothing. */
function useWhile<S>(live: boolean, now: S): S {
  const held = useRef(now)
  if (live) held.current = now
  return held.current
}

const Content = memo(function Content({ live }: { live: boolean }) {
  const { top, dock } = usePanelEdges()
  const all = useLists((s) => (live ? s : null))
  const lists = useWhile(live, all ?? useLists.getState())
  const hosts = useHosts((s) => s.hosts)
  const only = usePlace((s) => s.only)
  const tab = usePlace((s) => s.tab)
  const shown = useMemo(() => hosts.filter((h) => !only || h.id === only), [hosts, only])
  const parts = useMemo(
    () =>
      shown.flatMap((host) => {
        const mine = lists[host.id]
        return mine ? [{ host, lists: mine, ...groupsOf(host.id, mine) }] : []
      }),
    [shown, lists],
  )
  const waiting = useMemo(() => homeOf(lists, only).asks.length, [lists, only])
  const bots = parts.flatMap(({ host, lists }) => lists.bots.map((bot) => ({ host, lists, bot })))
  const pinned = {
    sessions: parts.flatMap((p) => p.pinned.sessions),
    folders: parts.flatMap((p) => p.pinned.folders),
  }
  return (
    <>
      <Faded style={{ width: LIST, marginTop: top - 16, marginBottom: dock + 50 }}>
        <View style={styles.list}>
          <Go tab="home" icon="home" name="Home" on={tab === 'home'}>
            {waiting > 0 && <Waiting n={waiting} />}
          </Go>
          <Go tab="library" icon="library" name="Library" on={tab === 'library'} />
          <Go tab="computers" icon="laptop" name="Computers" on={tab === 'computers'} />
          {hosts.length > 0 && <Bots bots={bots} />}
          {(pinned.sessions.length > 0 || pinned.folders.length > 0) && (
            <>
              <Caption>{say('Pinned')}</Caption>
              {pinned.sessions.map(({ hostId, session }) => (
                <SessionRow key={`${hostId}/${session.id}`} hostId={hostId} session={session} top />
              ))}
              {pinned.folders.map((folder) => (
                <FolderRow key={folder.key} folder={folder} />
              ))}
            </>
          )}
          {parts.map(({ host, lists, groups }) => {
            const inside = groups.map((group) => (
              <View key={group.key}>
                {group.name !== null && <Caption>{group.name}</Caption>}
                {group.folders.map((folder) => (
                  <FolderRow key={folder.key} folder={folder} />
                ))}
              </View>
            ))
            // With one computer shown, its name would only repeat what the foot says.
            return shown.length === 1 ? (
              <View key={host.id} style={styles.alone}>
                {inside}
              </View>
            ) : (
              <Computer key={host.id} host={host} lists={lists}>
                {inside}
              </Computer>
            )
          })}
        </View>
      </Faded>
      <Foot />
    </>
  )
})

function usePanelEdges() {
  const { bar, dock } = useEdges()
  return { top: bar, dock: Math.max(dock + 9, 24) }
}

const useFold = (key: string, start: boolean) => {
  const folded = usePrefs((s) => s.folded[key])
  const open = folded === undefined ? start : !folded
  const turn = () => {
    tick()
    setPrefs({ folded: { ...usePrefs.getState().folded, [key]: open } })
  }
  return [open, turn] as const
}

/** Points down when there is more and up when it can close; only going somewhere has the other arrow. */
function Arrow({ open }: { open: boolean }) {
  const t = useTheme()
  const turns = useAnimatedStyle(() => ({
    transform: [{ rotate: withTiming(open ? '180deg' : '0deg', { duration: 280 }) }],
  }))
  return (
    <Animated.View style={[styles.arrow, turns]}>
      <Icon name="chevron-down" size={15} color={t.ink3} />
    </Animated.View>
  )
}
/** What a folded line says of what it holds. */
function Inside({ open, children }: { open: boolean; children: ReactNode }) {
  const shows = useAnimatedStyle(() => ({ opacity: withTiming(open ? 0 : 1, { duration: 200 }) }))
  return <Animated.View style={[styles.end, shows]}>{children}</Animated.View>
}

function Go({
  tab,
  icon,
  name,
  on,
  children,
}: {
  tab: Tab
  icon: IconName
  name: Text
  on: boolean
  children?: ReactNode
}) {
  const t = useTheme()
  return (
    <RowPress
      onPress={() => {
        setTab(tab)
        pull(false)
      }}
      accessibilityState={{ selected: on }}
      style={[styles.go, on && { backgroundColor: t.selected }]}
    >
      <View style={styles.lead}>
        <Icon name={icon} size={21} color={t.ink} />
      </View>
      <T lines={1} style={[styles.goName, { color: t.ink }]}>
        {say(name)}
      </T>
      {children}
    </RowPress>
  )
}
function Waiting({ n }: { n: number }) {
  const t = useTheme()
  return (
    <T style={{ fontSize: 13, fontWeight: '500', color: t.foxInk }}>{say('{n} waiting', { n })}</T>
  )
}
function Caption({ children }: { children: ReactNode }) {
  const t = useTheme()
  return (
    <T lines={1} style={[styles.caption, { color: t.ink3 }]}>
      {children}
    </T>
  )
}

interface BotAt {
  host: Host
  lists: Lists
  bot: BotView
}
/** Every Bot; folded, their faces stay in the line. */
function Bots({ bots }: { bots: BotAt[] }) {
  const t = useTheme()
  const [open, turn] = useFold('bots', true)
  return (
    <>
      <RowPress onPress={turn} accessibilityState={{ expanded: open }} style={styles.head}>
        <T style={[styles.headName, { color: t.ink2 }]}>Bot</T>
        <View style={styles.mini}>
          {!open &&
            bots.slice(0, 5).map(({ host, bot }) => (
              <View key={`${host.id}/${bot.id}`} style={styles.miniFace}>
                <BotFace hostId={host.id} bot={bot} size={26} />
                {bot.status === 'needs_you' ? (
                  <View style={[styles.miniDot, { backgroundColor: t.fox, borderColor: t.page }]} />
                ) : bot.unread ? (
                  <View style={[styles.miniDot, { backgroundColor: t.on, borderColor: t.page }]} />
                ) : null}
              </View>
            ))}
        </View>
        <Arrow open={open} />
      </RowPress>
      <Fold open={open}>
        {bots.map((at) => (
          <BotRow key={`${at.host.id}/${at.bot.id}`} {...at} />
        ))}
        <RowPress
          onPress={() => {
            pull(false)
            navigation.navigate('NewBot')
          }}
          style={styles.bot}
        >
          <View style={styles.newBot}>
            <Icon name="plus" size={20} color={t.ink2} />
          </View>
          <T lines={1} style={{ flex: 1, fontSize: 15, lineHeight: 20, color: t.ink2 }}>
            {say('New Bot')}
          </T>
        </RowPress>
      </Fold>
    </>
  )
}
function BotRow({ host, lists, bot }: BotAt) {
  const t = useTheme()
  const line = botLine(host.id, bot, lists)
  return (
    <RowPress
      onPress={() => {
        openBot(host.id, bot, { over: true })
        pull(false)
      }}
      style={styles.bot}
    >
      <BotFace hostId={host.id} bot={bot} size={34} />
      <View style={styles.grow}>
        <T lines={1} style={[styles.botName, { color: t.ink }]}>
          {bot.name}
        </T>
        <T
          lines={1}
          style={[styles.botLine, { color: line.state === 'waits' ? t.foxInk : t.ink2 }]}
        >
          {line.text}
        </T>
      </View>
      <View style={styles.end}>
        {line.state === 'waits' ? (
          <Dot kind="waits" />
        ) : line.state === 'runs' ? (
          <Dots />
        ) : (
          <>
            {!!line.at && <T style={[styles.when, { color: t.ink3 }]}>{line.at}</T>}
            {line.state === 'done' && <Dot />}
          </>
        )}
      </View>
    </RowPress>
  )
}

function Computer({ host, lists, children }: { host: Host; lists: Lists; children: ReactNode }) {
  const t = useTheme()
  const [open, turn] = useFold(`${host.id}/host`, true)
  const online = useHosts((s) => s.connections[host.id]?.state === 'online')
  const sessions = Object.values(lists.sessions)
  return (
    <>
      <RowPress onPress={turn} accessibilityState={{ expanded: open }} style={styles.computer}>
        <SystemMark platform={host.platform} size={15} />
        <T lines={1} style={[styles.computerName, { color: t.ink }]}>
          {nameOf(host)}
        </T>
        <View style={[styles.online, { backgroundColor: online ? t.ok : t.faint }]} />
        <View style={styles.grow} />
        <Inside open={open}>
          {sessions.some(waits) ? <Dot kind="waits" /> : sessions.some(active) ? <Dots /> : null}
        </Inside>
        <Arrow open={open} />
      </RowPress>
      <Fold open={open}>{children}</Fold>
    </>
  )
}

function FolderRow({ folder }: { folder: Folder }) {
  const t = useTheme()
  const [open, turn] = useFold(folder.key, startsOpen(folder))
  const { project, sessions, total } = folder
  const name = project?.name ?? say('No project')
  return (
    <>
      <RowPress onPress={turn} accessibilityState={{ expanded: open }} style={styles.folder}>
        <View style={styles.lead}>
          {!project ? (
            <Icon name="folder" size={20} color={t.ink2} />
          ) : project.icon?.kind === 'emoji' ? (
            <T style={{ fontSize: 17 }}>{project.icon.value}</T>
          ) : (
            <Drawing name={project.repositories?.length ? 'repository' : 'folder'} size={21} />
          )}
        </View>
        <T lines={1} style={[styles.folderName, { color: t.ink }]}>
          {name}
        </T>
        <Inside open={open}>
          {folder.waiting ? (
            <Dot kind="waits" />
          ) : folder.running ? (
            <Dots />
          ) : (
            <>
              {total > 0 && <T style={[styles.when, { color: t.ink3 }]}>{when(folder.movedAt)}</T>}
              {folder.news && <Dot />}
            </>
          )}
        </Inside>
        <Arrow open={open} />
      </RowPress>
      <Fold open={open}>
        {sessions.map((session) => (
          <SessionRow key={session.id} hostId={folder.hostId} session={session} />
        ))}
        {sessions.length === 0 && (
          <T style={[styles.none, { color: t.ink3 }]}>{say('No sessions yet')}</T>
        )}
      </Fold>
    </>
  )
}
const SessionRow = memo(function SessionRow({
  hostId,
  session,
  top,
}: {
  hostId: string
  session: SessionSummary
  /** Beside the projects rather than in one. */
  top?: boolean
}) {
  const t = useTheme()
  return (
    <RowPress
      onPress={() => go(hostId, session.id)}
      style={[styles.session, top && { paddingLeft: 6 }]}
    >
      <View style={styles.lead}>
        <AgentMark agentId={session.agentId} size={17} />
      </View>
      <T lines={1} style={[styles.sessionName, { color: t.ink }]}>
        {session.title ?? say('New session')}
      </T>
      <View style={styles.end}>
        {waits(session) ? (
          <Dot kind="waits" />
        ) : active(session) ? (
          <Dots />
        ) : (
          <>
            <T style={[styles.when, { color: t.ink3 }]}>{when(movedAt(session))}</T>
            {unread(session) && <Dot />}
          </>
        )}
      </View>
    </RowPress>
  )
})

/** Who is signed in, which computer the list shows, and Settings. */
function Foot() {
  const t = useTheme()
  const { dock } = usePanelEdges()
  const profile = useAccount((s) => s.profile)
  const hosts = useHosts((s) => s.hosts)
  const only = usePlace((s) => s.only)
  const [menu, setMenu] = useState(false)
  const picked = hosts.find((h) => h.id === only)
  const name = profile?.name || profile?.email.split('@', 1)[0] || say('Not signed in')
  return (
    <>
      {menu && (
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityLabel={say('Close')}
          onPress={() => setMenu(false)}
        />
      )}
      <View pointerEvents="box-none" style={[styles.foot, { bottom: dock }]}>
        <View style={styles.who}>
          <View style={[styles.face, { backgroundColor: t.dark ? '#3a3f4b' : '#2b3040' }]}>
            {profile?.avatarUrl ? (
              <Image source={{ uri: profile.avatarUrl }} style={styles.picture} />
            ) : profile ? (
              <T style={styles.initial}>{name[0]?.toUpperCase()}</T>
            ) : (
              <Icon name="user" size={19} color="#ffffff" />
            )}
          </View>
          <T lines={1} style={[styles.whoName, { color: t.ink }]}>
            {name}
          </T>
        </View>
        {hosts.length > 0 && (
          <View style={[styles.plate, { backgroundColor: t.card, boxShadow: t.glassShadow }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={say('Switch computer')}
              onPress={() => {
                tick()
                setMenu(!menu)
              }}
              style={styles.switch}
            >
              {picked ? (
                <SystemMark platform={picked.platform} size={17} color={menu ? t.blue : t.ink} />
              ) : (
                <Icon name="laptop" size={18} color={menu ? t.blue : t.ink} />
              )}
              <T lines={1} style={[styles.switchName, { color: menu ? t.blue : t.ink }]}>
                {picked
                  ? nameOf(picked)
                  : hosts.length === 1
                    ? nameOf(hosts[0])
                    : say('All computers')}
              </T>
              <Icon name="unfold-more" size={14} color={menu ? t.blue : t.ink3} />
            </Pressable>
          </View>
        )}
      </View>
      {menu && <Pick close={() => setMenu(false)} bottom={dock + 56} />}
    </>
  )
}
function Pick({ close, bottom }: { close: () => void; bottom: number }) {
  const t = useTheme()
  const { hosts, connections } = useHosts()
  const only = usePlace((s) => s.only)
  const grown = useSharedValue(0)
  const grows = useAnimatedStyle(() => ({
    opacity: grown.value,
    transform: [{ scale: 0.9 + grown.value * 0.1 }],
  }))
  const row = (id: string | null, mark: ReactNode, name: string, end: string) => (
    <RowPress
      key={id ?? ''}
      accessibilityState={{ selected: only === id }}
      onPress={() => {
        tick()
        setOnly(id)
        close()
      }}
      style={styles.pick}
    >
      <View style={styles.lead}>{mark}</View>
      <T lines={1} style={{ flex: 1, fontSize: 15.5, color: t.ink }}>
        {name}
      </T>
      <T style={{ fontSize: 12.5, color: t.ink3 }}>{end}</T>
      <View style={{ width: 17 }}>
        {only === id && <Icon name="check" size={17} color={t.blue} />}
      </View>
    </RowPress>
  )
  return (
    <Animated.View
      onLayout={() => {
        grown.value = withTiming(1, { duration: 180 })
      }}
      style={[
        styles.menu,
        {
          bottom,
          backgroundColor: t.card,
          borderColor: t.line2,
          boxShadow: '0 12px 36px rgba(0,0,0,0.18)',
        },
        grows,
      ]}
    >
      {row(null, <Icon name="laptop" size={18} color={t.ink} />, say('All computers'), '')}
      {hosts.map((host) =>
        row(
          host.id,
          <SystemMark platform={host.platform} size={16} />,
          nameOf(host),
          connections[host.id]?.state === 'online' ? '' : say('Offline'),
        ),
      )}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  list: { paddingTop: 16, paddingBottom: 14, paddingLeft: 12, paddingRight: 4 },
  grow: { flex: 1 },
  lead: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  end: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  when: { fontSize: 13, fontVariant: ['tabular-nums'] },
  arrow: { marginLeft: 5, marginRight: 4 },
  go: {
    height: 41,
    paddingLeft: 6,
    paddingRight: 12,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderCurve: 'continuous',
  },
  goName: { flex: 1, fontSize: 16, lineHeight: 21, fontWeight: '600' },
  caption: {
    paddingTop: 9,
    paddingBottom: 2,
    paddingHorizontal: 8,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '500',
  },
  head: {
    height: 38,
    marginTop: 8,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
  },
  headName: { flex: 1, fontSize: 13.5, lineHeight: 18, fontWeight: '500' },
  mini: { flexDirection: 'row', gap: 6, paddingRight: 4 },
  miniFace: { width: 29, alignItems: 'center' },
  miniDot: {
    position: 'absolute',
    right: -1,
    top: -3,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
  },
  newBot: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  bot: {
    height: 47,
    paddingLeft: 5,
    paddingRight: 8,
    gap: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 13,
    borderCurve: 'continuous',
  },
  botName: { fontSize: 15, lineHeight: 19, fontWeight: '600' },
  botLine: { fontSize: 12.5, lineHeight: 17 },
  computer: {
    height: 40,
    marginTop: 10,
    paddingHorizontal: 8,
    gap: 7,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
  },
  computerName: { flexShrink: 1, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  online: { width: 7, height: 7, borderRadius: 4, marginLeft: 1 },
  alone: { marginTop: 12 },
  folder: {
    height: 40,
    paddingLeft: 6,
    paddingRight: 8,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderCurve: 'continuous',
  },
  folderName: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  session: {
    height: 40,
    paddingLeft: 22,
    paddingRight: 8,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderCurve: 'continuous',
  },
  sessionName: { flex: 1, fontSize: 15, lineHeight: 20 },
  none: { paddingLeft: 56, fontSize: 14, lineHeight: 36 },
  foot: {
    position: 'absolute',
    left: 18,
    right: 16,
    height: 46,
    gap: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  face: {
    width: 38,
    height: 38,
    borderRadius: 19,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  picture: { width: 38, height: 38 },
  initial: { fontSize: 15, fontWeight: '600', color: '#ffffff' },
  whoName: { flexShrink: 1, fontSize: 16, lineHeight: 21, fontWeight: '600' },
  plate: { height: 46, borderRadius: 23, paddingHorizontal: 2, flexDirection: 'row' },
  switch: {
    height: 46,
    maxWidth: 190,
    paddingLeft: 13,
    paddingRight: 12,
    gap: 7,
    flexDirection: 'row',
    alignItems: 'center',
  },
  switchName: { flexShrink: 1, fontSize: 14.5, fontWeight: '500' },
  menu: {
    position: 'absolute',
    right: 16,
    width: 256,
    padding: 5,
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    transformOrigin: '70% 100%',
  },
  pick: {
    height: 46,
    paddingLeft: 7,
    paddingRight: 9,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 15,
    borderCurve: 'continuous',
  },
})
