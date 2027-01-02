import {
  KeyboardAwareLegendList,
  useKeyboardChatComposerInset,
  useKeyboardScrollToEnd,
} from '@legendapp/list/keyboard'
import type { LegendListRef } from '@legendapp/list/react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react'
import {
  ActivityIndicator,
  AppState,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native'
import { KeyboardStickyView, useKeyboardState } from 'react-native-keyboard-controller'
import Animated, { ZoomIn, ZoomOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { limitsHoldingModel, showsPlanLimitsForAccount } from '@shared/plan-limits'
import { threadEntries, type ThreadState, type ToolEntry, type UserContent } from '@shared/thread'
import { turnPhase } from '@shared/turn-phase'
import { archive, pin, remove, rename } from '@/core/actions'
import { chatOf, openChats } from '@/core/bots'
import { useBranch } from '@/core/branch'
import { agentName, handOver, sendOver, setOption, useHandover, useSeat } from '@/core/handover'
import { folderOf, homeOf, unread, waits } from '@/core/home'
import { tightest } from '@/core/limits'
import { ask } from '@/core/net/ask'
import { isWaiting, respond } from '@/core/net/asks'
import { nameOf, request, useHosts, wake } from '@/core/net/hosts'
import { useHostLists, useLists, useSummary } from '@/core/net/lists'
import {
  isRunning,
  loadOlder,
  retryThread,
  sendMessage,
  useReplica,
  watchThread,
} from '@/core/net/threads'
import { inBubbles, rowsOf, textOf, type Row } from '@/core/rows'
import { keepOpened } from '@/core/search'
import { baseName } from '@/core/tools'
import { hueOf } from '@/design/BotFace'
import { Glass, GlassSource } from '@/design/Glass'
import { Icon } from '@/design/Icon'
import { Folder, Pie, Ring } from '@/design/Meters'
import { Press, SystemMark, T, tick } from '@/design/parts'
import { Shade } from '@/design/Shade'
import { useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say, type Text } from '@/i18n'
import { showChats } from '../bot/Chats'
import { Hands } from '../bot/Hands'
import { BOT_HEAD, BotHead } from '../bot/Head'
import { navigation as root, type Pages } from '../nav'
import { useEdges } from '../place'
import { Head, Top } from '../Top'
import { AroundContext, beforeToggle, type Around } from './around'
import { showAgentPanel } from './AgentPanel'
import { AskDock } from './AskDock'
import { Box, type BoxHandle } from './Box'
import { showContext } from './Context'
import { askText, confirm, pickMode, pickMore, showMenu } from './pickers'
import { PlanList, Title } from './Plan'
import { Queue } from './Queue'
import { RowView } from './Rows'

/** A row that opens grows downwards; what is above it stays where it is. */
const holdTop = { data: true, size: true, anchor: 'start' } as const
const follow = { animated: true } as const
const keyOf = (row: Row) => row.key
const typeOf = (row: Row) => (row.type === 'md' ? `md-${row.block}` : row.type)
const draw = ({ item }: { item: Row }) => (
  <View style={[styles.item, item.type === 'md' && item.at?.last === false && styles.joined]}>
    <RowView row={item} />
  </View>
)
const phases: Record<string, Text> = {
  thinking: 'Thinking',
  execute: 'Running a command',
  read: 'Reading',
  search: 'Searching',
  fetch: 'Opening a page',
  edit: 'Editing',
  compacting: 'Making room in the context',
  waiting_background: 'Waiting for background work',
  waiting_model: 'Waiting for the model',
  working: 'Working',
}
/** These show by themselves, in the reply or at the foot of the page. */
const quiet = new Set(['writing', 'approval', 'question'])

/** The first thing of this turn that waits for an answer. */
function askedOf(state: ThreadState | null): (ToolEntry & { permission: object }) | undefined {
  if (!state) return undefined
  let found
  for (let i = state.order.length - 1; i >= 0; i--) {
    const entry = state.byId[state.order[i]!]
    if (!entry || entry.kind === 'user') break
    if (isWaiting(entry)) found = entry
  }
  return found
}

export function Session({ navigation, route }: NativeStackScreenProps<Pages, 'Session'>) {
  const { hostId, sessionId } = route.params
  const t = useTheme()
  const edges = useEdges()
  const { bottom } = useSafeAreaInsets()
  const replica = useReplica(hostId, sessionId)
  const summary = useSummary(hostId, sessionId)
  const { agents, bots, sessions } = useHostLists(hostId)
  const host = useHosts((s) => s.hosts.find((h) => h.id === hostId))
  const connection = useHosts((s) => s.connections[hostId])
  const others = useLists(
    (all) =>
      homeOf(all).asks.filter((p) => p.hostId !== hostId || p.session.id !== sessionId).length,
  )
  const { state } = replica
  const view = state?.session
  const running = isRunning(view)
  const { bot, chat } = useMemo(() => chatOf(bots, sessionId), [bots, sessionId]) ?? {}
  const project = view?.projectPath ?? summary?.projectPath
  const folder = (summary && folderOf(summary)) || project
  const scratch = summary?.scratch || !project
  const online = connection?.state === 'online'
  const branch = useBranch(hostId, bot || scratch || !online ? undefined : folder, running)

  const bubbles = !!bot
  const botId = bot?.id
  const hue = bot && hueOf(bot.avatar)
  const rows = useMemo(() => {
    if (!state) return []
    // What waits for an answer is at the foot of the page; only a plan is read up here.
    const all = rowsOf(threadEntries(state), replica.sending, `${hostId}/${sessionId}/`).filter(
      (row) => row.type !== 'ask' || !!row.entry.permission?.plan,
    )
    const { phase } = turnPhase(state)
    const last = all.at(-1)
    const busy = last?.type === 'work' && phase !== 'thinking' && phase !== 'working'
    const since = state.session.turnStartedAt
    if (state.session.status === 'starting')
      all.push({ type: 'status', key: 'status', text: say('Starting'), since: null })
    else if (running && !quiet.has(phase) && !busy)
      all.push({
        type: 'status',
        key: 'status',
        text: say(phases[phase] ?? 'Working'),
        since: since ? since - replica.clock : null,
      })
    return bubbles ? inBubbles(all) : all
  }, [state, replica.sending, replica.clock, hostId, sessionId, running, bubbles])
  const plan = useMemo(() => {
    const id = state?.order.findLast((e) => state.byId[e]?.kind === 'plan')
    const entry = id ? state!.byId[id] : replica.plan
    return entry?.kind === 'plan' ? entry.items : []
  }, [state, replica.plan])
  const asked = useMemo(() => askedOf(state), [state])

  // ---- the list, which stays at its end until the reader goes up
  const list = useRef<LegendListRef>(null)
  const foot = useRef<ComponentRef<typeof View>>(null)
  const box = useRef<BoxHandle>(null)
  const touched = useRef(false)
  const [away, setAway] = useState(false)
  /** What is above the first look has been scrolled under the bar. */
  const [under, setUnder] = useState(false)
  const [typing, setTyping] = useState(false)
  const keys = useKeyboardState((s) => s.isVisible)
  const [planned, setPlanned] = useState(false)
  /** The request the user answers in words, so the message box is back in its place. */
  const [worded, setWorded] = useState<string | null>(null)
  const { contentInsetEndAdjustment, onComposerLayout } = useKeyboardChatComposerInset(
    list,
    foot as never,
    150 + bottom,
  )
  const { freeze, scrollMessageToEnd } = useKeyboardScrollToEnd({ listRef: list })
  const ready = rows.length > 0 || (!!state && !running)

  useEffect(() => watchThread(hostId, sessionId), [hostId, sessionId])
  useEffect(() => keepOpened(hostId, sessionId), [hostId, sessionId])
  // The computer knows what is in front, so a turn that ends here is not unread.
  useEffect(() => {
    if (!online) return
    const show = (sessionIds: string[], opened?: string[]) => {
      void request(hostId, 'sessions.show', {
        sessionIds,
        focused: true,
        ...(opened ? { opened } : {}),
      }).catch(() => undefined)
      if (botId)
        void ask(hostId, 'bots.show', {
          botId: sessionIds.length ? botId : null,
          chatSessionId: sessionIds[0] ?? null,
          ...(opened ? { opened: true } : {}),
        }).catch(() => undefined)
    }
    show([sessionId], [sessionId])
    const watch = AppState.addEventListener(
      'change',
      (s) => s !== 'inactive' && show(s === 'active' ? [sessionId] : []),
    )
    return () => {
      watch.remove()
      show([])
    }
  }, [hostId, sessionId, online, botId])
  useEffect(() => {
    const hold = () => {
      touched.current = true
      list.current?.cancelScroll()
    }
    beforeToggle.add(hold)
    return () => void beforeToggle.delete(hold)
  }, [])
  // What came in while another page was in front is there on the way back, if this one was at its end.
  useEffect(() => {
    let atEnd = false
    const left = navigation.addListener('blur', () => {
      const now = list.current?.getState()
      atEnd = !!now && now.distanceFromEnd < 80
    })
    const back = navigation.addListener('focus', () => {
      if (!atEnd) return
      for (const ms of [0, 250, 600])
        setTimeout(() => void list.current?.scrollToEnd({ animated: false }), ms)
    })
    return () => {
      left()
      back()
    }
  }, [navigation])
  // Rows measured late can leave the first look short of the end or past it; put it right until it is touched.
  useEffect(() => {
    if (!ready) return
    const settle = [150, 400, 800, 1300].map((ms) =>
      setTimeout(() => {
        const now = list.current?.getState()
        const off = now ? now.contentLength - now.scrollLength - now.scroll : 0
        if (!touched.current && Math.abs(off) > 2)
          void list.current!.scrollToEnd({ animated: false })
      }, ms),
    )
    return () => settle.forEach(clearTimeout)
  }, [ready])

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement, contentInset } = e.nativeEvent
    const end = contentSize.height + contentInset.bottom - layoutMeasurement.height
    setAway(end - contentOffset.y > 500)
    setUnder(contentOffset.y > 40)
  }, [])
  const older = useCallback(() => void loadOlder(hostId, sessionId), [hostId, sessionId])

  // ---- what the user does
  const tell = (method: string, more: object = {}) =>
    void request(hostId, method, { sessionId, ...more }).catch(failed(say('That did not work')))
  const set = (optionId: string, value: string | boolean) =>
    void setOption(hostId, sessionId, optionId, value).catch(failed(say('That did not work')))
  const send = async (content: UserContent[]) => {
    requestAnimationFrame(() => void scrollMessageToEnd({ animated: true, closeKeyboard: false }))
    if (!running && (await sendOver(hostId, sessionId, content))) return
    if (!asked || worded !== asked.id) return sendMessage(hostId, sessionId, content)
    // Words in place of a yes or no: the agent reads them with the no where it can, or right after it.
    const { requestId, options } = asked.permission
    const noting = options.find((o) => o.note && o.kind?.startsWith('reject'))
    const text = textOf(content)
    if (noting && content.every((c) => c.type === 'text'))
      return respond(hostId, sessionId, requestId, { optionId: noting.id, note: text })
    const { itemId } = await request<{ itemId: string | null }>(hostId, 'sessions.send', {
      sessionId,
      content,
    })
    if (itemId) await request(hostId, 'sessions.sendNow', { sessionId, itemId })
  }
  const news = (id: string | null) => {
    const other = id ? sessions[id] : undefined
    return !!other && (waits(other) || unread(other))
  }
  const title = bot?.name ?? summary?.title ?? view?.title ?? say('New session')
  const pinned = !!summary?.pinnedAt
  const gone = () => (navigation.canGoBack() ? navigation.goBack() : undefined)
  const menu = () =>
    showMenu(title, [
      [
        {
          icon: 'pin',
          name: say(pinned ? 'Unpin' : 'Pin'),
          onPress: () => void pin(hostId, sessionId, !pinned).catch(failed(say('Not pinned'))),
        },
        {
          icon: 'edit',
          name: say('Rename'),
          onPress: () =>
            askText(say('Rename'), title, (name) =>
              rename(hostId, sessionId, name).catch(failed(say('Not renamed'))),
            ),
        },
        {
          icon: 'archive',
          name: say('Archive'),
          onPress: () =>
            void archive(hostId, sessionId).then(
              () => {
                gone()
                toast(say('Archived'))
              },
              failed(say('Not archived')),
            ),
        },
      ],
      [
        {
          icon: 'delete-02',
          name: say('Delete'),
          bad: true,
          onPress: () =>
            confirm(
              say('Delete this session?'),
              say('It goes from the computer too and cannot be brought back.'),
              say('Delete'),
              () => void remove(hostId, sessionId).then(gone, failed(say('Not deleted'))),
            ),
        },
      ],
    ])
  const { agentId, options } = useSeat(hostId, sessionId)
  const next = useHandover(hostId, sessionId)
  const mode = options.find((o) => o.category === 'mode')
  const around = useMemo<Around>(
    () => ({ hostId, sessionId, project: folder, live: true, hue }),
    [hostId, sessionId, folder, hue],
  )
  const shown = asked && worded !== asked.id ? asked : undefined
  const readOnly = view?.origin === 'subagent'
  // What is used of the plan, and of the context.
  const seated = agents.find((a) => a.id === agentId)
  const allowed = showsPlanLimitsForAccount(seated?.account ?? null, seated?.limits ?? [])
    ? tightest(
        limitsHoldingModel(
          seated?.limits ?? [],
          options.find((o) => o.category === 'model'),
        ),
      )
    : undefined
  const { usage } = view ?? {}
  const context = usage?.size ? Math.round((usage.used / usage.size) * 100) : null
  const meters = [
    ...(allowed
      ? [
          {
            Meter: Ring,
            percent: allowed.percent,
            name: say('{n}% of the allowance used', { n: allowed.percent }),
          },
        ]
      : []),
    ...(context !== null
      ? [
          {
            Meter: Pie,
            percent: context,
            name: say('{n}% of the context used', { n: context }),
          },
        ]
      : []),
  ]

  return (
    <AroundContext.Provider value={around}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <GlassSource>
          {ready ? (
            <KeyboardAwareLegendList
              ref={list}
              data={rows}
              keyExtractor={keyOf}
              getItemType={typeOf}
              renderItem={draw}
              estimatedItemSize={110}
              drawDistance={700}
              recycleItems
              initialScrollAtEnd
              alignItemsAtEnd={false}
              onStartReached={older}
              onStartReachedThreshold={1.5}
              maintainScrollAtEnd={follow}
              maintainScrollAtEndThreshold={0.1}
              maintainVisibleContentPosition={holdTop}
              contentInsetEndAdjustment={contentInsetEndAdjustment}
              keyboardOffset={bottom}
              keyboardLiftBehavior="whenAtEnd"
              freeze={freeze}
              keyboardDismissMode="interactive"
              keyboardShouldPersistTaps="handled"
              contentInsetAdjustmentBehavior="never"
              showsVerticalScrollIndicator={false}
              onScroll={onScroll}
              onTouchStart={() => void (touched.current = true)}
              scrollEventThrottle={32}
              ListHeaderComponent={
                <>
                  <View
                    style={{
                      height:
                        (bot ? edges.bar + BOT_HEAD : edges.top + 4) +
                        (replica.older !== null ? 30 : 0),
                    }}
                  >
                    {replica.older !== null && (
                      <ActivityIndicator
                        style={{ position: 'absolute', bottom: 8, left: 0, right: 0 }}
                      />
                    )}
                  </View>
                  {bot && <Hands hostId={hostId} botId={bot.id} />}
                </>
              }
              ListEmptyComponent={
                <Word title={say('Nothing here yet')} text={say('Write what it should do.')} />
              }
            />
          ) : (
            <Opening
              error={replica.error}
              away={!!connection && !online && connection.state !== 'connecting'}
              name={host ? nameOf(host) : ''}
              again={() => {
                wake(hostId)
                retryThread(hostId, sessionId)
              }}
            />
          )}
          {!bot && <Head />}
        </GlassSource>
        {bot && <BotHead hostId={hostId} bot={bot} small={under || keys} />}
        {planned && (
          <PlanList items={plan} top={edges.bar + 48} onClose={() => setPlanned(false)} />
        )}
        <Top
          left={[{ icon: 'back', name: 'Back', count: others, onPress: () => root.goBack() }]}
          right={
            readOnly
              ? undefined
              : bot
                ? [
                    {
                      icon: 'bubble-chat',
                      name: 'Chats',
                      dot: openChats(bot).some(
                        (c) => c.sessionId !== sessionId && news(c.sessionId),
                      ),
                      onPress: () => showChats(hostId, bot.id, sessionId),
                    },
                  ]
                : [{ icon: 'more', name: 'More', onPress: menu }]
          }
          title={
            bot ? undefined : (
              <Title
                title={title}
                plan={running ? plan : []}
                open={planned}
                onPlan={() => {
                  tick()
                  setPlanned(!planned)
                }}
                branch={branch}
                note={scratch ? '' : baseName(project!)}
              />
            )
          }
        />
        <KeyboardStickyView
          style={styles.dock}
          offset={{ closed: 0, opened: edges.rest - 8 }}
          pointerEvents="box-none"
        >
          <Shade
            image={`linear-gradient(${t.bg}00, ${t.bg} 64px)`}
            style={[StyleSheet.absoluteFill, { top: -18 }]}
          />
          {away && (
            <Animated.View
              entering={ZoomIn.duration(160)}
              exiting={ZoomOut.duration(140)}
              style={styles.jump}
            >
              <Press
                accessibilityLabel={say('To the end')}
                onPress={() => {
                  tick()
                  void list.current?.scrollToEnd({ animated: true })
                }}
              >
                <Glass style={styles.round}>
                  <View style={{ transform: [{ rotate: '180deg' }] }}>
                    <Icon name="arrow-up-02" size={20} color={t.ink} />
                  </View>
                </Glass>
              </Press>
            </Animated.View>
          )}
          <View
            ref={foot}
            onLayout={onComposerLayout}
            pointerEvents="box-none"
            style={{ paddingTop: 8, paddingBottom: edges.rest }}
          >
            {(view?.status === 'failed' || view?.status === 'auth_required') && (
              <T style={[styles.wrong, { color: t.badInk }]}>
                {view.error?.message ??
                  say(
                    view.status === 'failed'
                      ? 'The session could not start'
                      : 'Sign in to this agent on the computer first',
                  )}
              </T>
            )}
            {readOnly ? (
              <T style={[styles.wrong, { color: t.ink3 }]}>
                {say('This is a sub-agent: you can read along')}
              </T>
            ) : shown ? (
              <AskDock key={shown.id} entry={shown} onWrite={() => setWorded(shown.id)} />
            ) : (
              <>
                {asked && (
                  <Press
                    onPress={() => setWorded(null)}
                    hold={{ alignSelf: 'center' }}
                    style={[styles.back, { backgroundColor: t.foxBg }]}
                  >
                    <Icon name="arrow-turn-backward" size={16} color={t.foxInk} />
                    <T style={{ fontSize: 14, fontWeight: '500', color: t.foxInk }}>
                      {say('Back to the request')}
                    </T>
                  </Press>
                )}
                {next && !asked && (
                  <Press
                    accessibilityHint={say('Cancel')}
                    onPress={() => handOver(hostId, sessionId)}
                    hold={{ alignSelf: 'center' }}
                    style={[styles.back, { backgroundColor: t.blueBg }]}
                  >
                    <T style={{ fontSize: 14, fontWeight: '500', color: t.blue }}>
                      {say('{name} takes over from your next message', {
                        name: agentName(hostId, next.agentId),
                      })}
                    </T>
                    <Icon name="close" size={14} color={t.blue} />
                  </Press>
                )}
                <Queue
                  items={view?.queue ?? []}
                  paused={view?.queuePaused ?? false}
                  running={running}
                  typing={typing}
                  onNow={(itemId) => tell('sessions.sendNow', { itemId })}
                  onRemove={(itemId) => tell('sessions.unqueue', { itemId })}
                  onEdit={(item) => {
                    tell('sessions.unqueue', { itemId: item.id })
                    box.current?.write(item.content)
                  }}
                  onResume={() => tell('sessions.resumeQueue')}
                />
                <Box
                  ref={box}
                  draft={`${hostId}/${sessionId}`}
                  hostId={hostId}
                  agentId={agentId}
                  running={running && !asked}
                  options={options}
                  commands={view?.commands}
                  hint={bot && say('Give {name} something to do', { name: bot.name })}
                  autoFocus={!!asked}
                  onSend={send}
                  onStop={() => tell('sessions.cancel')}
                  onPlus={pickMore}
                  onMode={() => mode && pickMode(mode, set)}
                  onModel={() =>
                    showAgentPanel(() => useSeat(hostId, sessionId), {
                      set,
                      // A Bot keeps the agent it was made with.
                      choose: bot
                        ? undefined
                        : (id, picks) => handOver(hostId, sessionId, { agentId: id, picks }),
                      takeover: say('Takes over from your next message'),
                    })
                  }
                  onTyping={setTyping}
                  row={
                    <View style={styles.info}>
                      <View>
                        <SystemMark platform={host?.platform ?? ''} size={14} color={t.ink2} />
                        <View
                          style={[
                            styles.link,
                            online
                              ? { backgroundColor: '#2fb26a' }
                              : { backgroundColor: t.bg, borderWidth: 1.2, borderColor: t.ink3 },
                          ]}
                        />
                      </View>
                      <T lines={1} style={[styles.small, { flexShrink: 12, color: t.ink2 }]}>
                        {host ? nameOf(host) : ''}
                      </T>
                      <View style={{ marginLeft: 2, marginRight: -3 }}>
                        <Folder />
                      </View>
                      <T lines={1} style={[styles.small, { flexShrink: 1, color: t.ink2 }]}>
                        {bot
                          ? say("{name}'s workspace", { name: bot.name })
                          : scratch
                            ? say('No project')
                            : baseName(project!)}
                      </T>
                      <View style={{ flex: 1 }} />
                      {connection && !online && (
                        <T style={[styles.small, { color: t.warnInk }]}>
                          {say(connection.state === 'connecting' ? 'Connecting' : 'Offline')}
                        </T>
                      )}
                      {online &&
                        meters.map(({ Meter, percent, name }) => (
                          <Press
                            key={name}
                            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                            accessibilityLabel={name}
                            onPress={() => {
                              tick()
                              showContext(hostId, sessionId, () =>
                                navigation.navigate('Requests', { hostId, sessionId }),
                              )
                            }}
                            style={styles.used}
                          >
                            <Meter percent={percent} />
                            <T style={[styles.small, { color: t.ink2 }]}>{percent}%</T>
                          </Press>
                        ))}
                    </View>
                  }
                />
              </>
            )}
          </View>
        </KeyboardStickyView>
      </View>
    </AroundContext.Provider>
  )
}

/** Before there is anything to read: it opens, it cannot, or the computer is away. */
function Opening({
  error,
  away,
  name,
  again,
}: {
  error: string | null
  away: boolean
  name: string
  again: () => void
}) {
  const t = useTheme()
  if (!error && !away)
    return (
      <View style={styles.middle}>
        <ActivityIndicator />
      </View>
    )
  return (
    <Word
      title={away ? say('{name} is not connected', { name }) : say('The session did not open')}
      text={away ? say('It opens by itself once the computer is back.') : error!}
    >
      <Press onPress={again} style={[styles.again, { backgroundColor: t.blueBg }]}>
        <T style={{ fontSize: 15, fontWeight: '600', color: t.blue }}>{say('Try again')}</T>
      </Press>
    </Word>
  )
}
function Word({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  const t = useTheme()
  return (
    <View style={styles.middle}>
      <T
        style={{
          fontSize: 18,
          lineHeight: 25,
          fontWeight: '600',
          textAlign: 'center',
          color: t.ink,
        }}
      >
        {title}
      </T>
      <T style={{ fontSize: 15, lineHeight: 22, textAlign: 'center', color: t.ink2 }}>{text}</T>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  item: { paddingHorizontal: 18, paddingBottom: 14 },
  joined: { paddingBottom: 0 },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  jump: { position: 'absolute', alignSelf: 'center', top: -46, zIndex: 2 },
  round: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wrong: {
    paddingHorizontal: 24,
    paddingBottom: 10,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  back: {
    height: 36,
    gap: 6,
    marginBottom: 8,
    paddingHorizontal: 14,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
  },
  info: { height: 34, gap: 8, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center' },
  small: { fontSize: 12.5, fontWeight: '500', fontVariant: ['tabular-nums'] },
  link: { position: 'absolute', right: -5, top: -3, width: 5, height: 5, borderRadius: 3 },
  used: { gap: 5, flexDirection: 'row', alignItems: 'center' },
  middle: { flex: 1, gap: 8, padding: 36, alignItems: 'center', justifyContent: 'center' },
  again: {
    height: 42,
    marginTop: 10,
    paddingHorizontal: 20,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
