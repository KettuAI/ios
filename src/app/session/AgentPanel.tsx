import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native'
import Animated, { type CSSStyle } from 'react-native-reanimated'
import type { AgentStatus, KettuRole } from '@shared/agent-host'
import type { ConfigOption } from '@shared/config-option'
import { limitName, tightest } from '@/core/limits'
import {
  markOf,
  menuAgents,
  needsSignIn,
  ratingOf,
  shortList,
  startConfig,
  stopsOf,
  wordsOf,
  type Choice,
  type Picks,
  type Rating,
} from '@/core/models'
import { nameOf, request, useHosts } from '@/core/net/hosts'
import { useHostLists } from '@/core/net/lists'
import { Icon, type IconName } from '@/design/Icon'
import { AgentMark, Press, RowPress, T, tick } from '@/design/parts'
import { Handle, showSheet } from '@/design/Sheet'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { until } from '@/i18n/time'
import { Switch } from './pickers'
import { railed, Railed, Slot } from './rail'

/** What the panel works on, read anew while it is open. */
export interface Seat {
  hostId: string
  /** The agent in use and the options it runs with. */
  agentId: string
  options: ConfigOption[]
  /** A turn runs, so what only changes between turns is held. */
  running: boolean
}
interface Acts {
  set: (optionId: string, value: string | boolean) => void
  /** Takes another agent, with the values chosen for it here. */
  choose?: (agentId: string, picks: Picks) => void
  /** What picking another agent does, where it is more than starting with it. */
  takeover?: string
}

interface Roles {
  list: KettuRole[]
  /** The one the session starts as. */
  role: KettuRole | null
  play: (role: KettuRole | null) => void
}

const HEIGHT = 460
const ROLES = '/roles'
/** Who does the work, in one drawer: the computer's agents down the left and, beside them, the one looked at. */
export const showAgentPanel = (useSeat: () => Seat & { roles?: Roles }, acts: Acts) =>
  showSheet((close) => <AgentPanel useSeat={useSeat} acts={acts} close={close} />, { bare: HEIGHT })

function AgentPanel({
  useSeat,
  acts,
  close,
}: {
  useSeat: () => Seat & { roles?: Roles }
  acts: Acts
  close: () => void
}) {
  const t = useTheme()
  const { hostId, agentId, options, running, roles } = useSeat()
  const lists = useHostLists(hostId)
  const host = useHosts((s) => s.hosts.find((h) => h.id === hostId))
  const agents = menuAgents(lists.agents)
  const [looked, setLooked] = useState(agentId)
  const [more, setMore] = useState(false)
  const [wide, setWide] = useState(false)
  /** What the foot says about what was last touched. */
  const [hint, setHint] = useState<string | null>(null)
  const [picks, setPicks] = useState<Record<string, Picks>>({})
  const narrows = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(narrows.current), [])
  useEffect(() => void request(hostId, 'agents.checkOptions').catch(() => undefined), [hostId])

  const item = agents.find((a) => a.id === looked) ?? lists.agents.find((a) => a.id === looked)
  const using = looked === agentId
  const from = lists.options[looked]
  const shown = using ? options : from ? startConfig(from, picks[looked]) : []
  const model = shown.find((o) => o.category === 'model')
  const choices = model?.choices ?? []
  const short = shortList(choices, using ? model?.value : undefined)
  const rest = choices.filter((c) => !short.includes(c))
  const signedOut = !!item && needsSignIn(item)
  const name = item?.name ?? looked
  const held = (o?: ConfigOption) => running && (!using || !!o?.idleOnly)
  const change = (o: ConfigOption, value: string | boolean) => {
    if (using) acts.set(o.id, value)
    else setPicks((all) => ({ ...all, [looked]: { ...all[looked], [o.id]: value } }))
  }
  const pick = (choice: Choice) => {
    tick()
    if (using) change(model!, choice.value)
    else acts.choose?.(looked, { ...picks[looked], [model!.id]: choice.value })
    close()
  }
  const look = (id: string) => {
    tick()
    setLooked(id)
    setMore(false)
    setWide(false)
    setHint(null)
  }

  // ---- how it runs
  const effort = shown.find((o) => o.category === 'thought_level' && o.type !== 'boolean')
  const dial = effort && stopsOf(effort)
  const selects = shown.filter(
    (o) => o.category === 'model_config' && o.type !== 'boolean' && (o.choices?.length ?? 0) > 1,
  )
  const switches = shown.filter((o) => o.type === 'boolean')
  const between = say('Changes between turns')

  const near = item && tightest(item.limits)
  const foot = () => {
    if (looked === ROLES) return say('Pick a role to set this session up')
    if (signedOut) return say('Sign in on the computer to use {name}', { name })
    if (!using)
      return running
        ? say('Switch between turns')
        : (acts.takeover ?? say('Pick a model to start with {name}', { name }))
    if (hint) return hint
    if (near) {
      const limit = limitName(near.limit)
      const words = near.reached
        ? say('{limit}: used up', { limit })
        : say('{limit}: {n}% used', { limit, n: near.percent })
      const { resetsAt } = near.limit
      return resetsAt && resetsAt > Date.now()
        ? `${words}${say(', resets {when}', { when: until(resetsAt) })}`
        : words
    }
    return say('Agents on {name}', { name: nameOf(host) })
  }

  const row = (choice: Choice, plain = false) => {
    const words = wordsOf(choice)
    const on = using && choice.value === model?.value
    const rating = ratingOf(choice)
    const off = held(model) || (!using && !acts.choose)
    return (
      <RowPress
        key={choice.value}
        disabled={off}
        accessibilityState={{ selected: on, disabled: off }}
        onPress={() => pick(choice)}
        style={[styles.model, off && { opacity: 0.45 }]}
      >
        <AgentMark agentId={markOf(choice, looked)} size={17} />
        <View style={{ flex: 1 }}>
          <View style={railed.line}>
            <T
              lines={1}
              style={{
                flexShrink: 1,
                fontSize: 16,
                lineHeight: 20,
                fontWeight: '500',
                color: t.ink,
              }}
            >
              {words.name}
            </T>
            {on && <Icon name="check" size={14} color={t.blue} />}
          </View>
          {!plain && !!words.line && (
            <T lines={1} style={{ fontSize: 12, lineHeight: 15, color: t.ink3 }}>
              {words.line}
            </T>
          )}
        </View>
        {rating && <Pips rating={rating} lit={on} />}
      </RowPress>
    )
  }

  return (
    <Railed
      rail={
        <>
          {!!roles?.list.length && (
            <>
              <Slot
                name={say('Roles')}
                looked={looked === ROLES}
                using={false}
                onPress={() => look(ROLES)}
              >
                <Icon name="user-star-01" size={20} color={t.ink} />
              </Slot>
              <View style={[styles.cut, { backgroundColor: t.line2 }]} />
            </>
          )}
          {agents.map((a) => (
            <Slot
              key={a.id}
              name={a.name}
              looked={a.id === looked}
              using={a.id === agentId}
              // Another account of the same agent is listed too, so its color tells them apart.
              badge={
                a.color && agents.filter((b) => b.harnessId === a.harnessId).length > 1
                  ? t.accounts[a.color]
                  : undefined
              }
              dot={needsSignIn(a) ? t.fox : undefined}
              onPress={() => look(a.id)}
            >
              <AgentMark agentId={a.id} size={21} />
            </Slot>
          ))}
        </>
      }
    >
      <>
        {looked === ROLES && roles ? (
          <RoleList {...roles} agents={agents} close={close} />
        ) : more ? (
          <>
            <Handle>
              <View style={[railed.head, { alignItems: 'center' }]}>
                <Press
                  hitSlop={6}
                  onPress={() => setMore(false)}
                  style={[railed.line, { height: 44, marginLeft: -2 }]}
                >
                  <Icon name="chevron-left" size={15} color={t.ink} />
                  <T style={[railed.name, { color: t.ink }]}>{say('More models')}</T>
                  <T style={{ fontSize: 15, color: t.ink3 }}>{rest.length}</T>
                </Press>
                <View style={{ flex: 1 }} />
                <Columns />
              </View>
            </Handle>
            <ScrollView showsVerticalScrollIndicator={false}>
              {rest.map((c) => row(c, true))}
            </ScrollView>
          </>
        ) : (
          <>
            <Handle>
              <View style={railed.head}>
                <View style={{ flex: 1 }}>
                  <View style={railed.line}>
                    {item?.color && (
                      <View style={[styles.dot, { backgroundColor: t.accounts[item.color] }]} />
                    )}
                    <T lines={1} style={[railed.name, { flexShrink: 1, color: t.ink }]}>
                      {name}
                    </T>
                    {!!planOf(item) && (
                      <T lines={1} style={{ flexShrink: 1, fontSize: 15, color: t.ink3 }}>
                        · {planOf(item)}
                      </T>
                    )}
                    {signedOut ? (
                      <T style={[styles.tag, { color: t.foxInk }]}>{say('Sign in')}</T>
                    ) : (
                      near &&
                      (!using || near.percent >= 90) && (
                        <T
                          lines={1}
                          style={[
                            styles.tag,
                            {
                              color: near.reached
                                ? t.badInk
                                : near.percent >= 90
                                  ? t.foxInk
                                  : t.ink3,
                            },
                          ]}
                        >
                          {limitName(near.limit)} {near.percent}%
                        </T>
                      )
                    )}
                  </View>
                  {!!item?.account?.email && (
                    <T lines={1} style={{ fontSize: 12, lineHeight: 15, color: t.ink3 }}>
                      {item.account.email}
                    </T>
                  )}
                </View>
                {!signedOut && short.some(ratingOf) && <Columns />}
              </View>
            </Handle>
            {signedOut ? (
              <Empty agentId={looked} title={say('{name} isn’t signed in', { name })}>
                {say('Once it is signed in on the computer, its models are listed here.')}
              </Empty>
            ) : !choices.length && !using ? (
              <Empty agentId={looked} title={name}>
                {say('Its models show here once it has run.')}
              </Empty>
            ) : !choices.length && !dial?.stops.length && !switches.length ? (
              <Empty agentId={looked} title={name}>
                {say('It picks its own model.')}
              </Empty>
            ) : (
              <ScrollView
                showsVerticalScrollIndicator={false}
                alwaysBounceVertical={false}
                contentContainerStyle={{ flexGrow: 1 }}
              >
                {short.map((c) => row(c))}
                {rest.length > 0 && (
                  <RowPress onPress={() => setMore(true)} style={styles.setting}>
                    <T style={{ flex: 1, fontSize: 15, color: t.ink2 }}>{say('More models')}</T>
                    <T style={{ fontSize: 15, color: t.ink3 }}>{rest.length}</T>
                    <Icon name="chevron-right" size={13} color={t.ink3} />
                  </RowPress>
                )}
                <View style={{ flex: 1 }} />
                {(!!dial?.stops.length || selects.length > 0 || switches.length > 0) && (
                  <View style={[styles.settings, { borderColor: t.line2 }]}>
                    {effort && !!dial?.stops.length && (
                      <Effort
                        name={say('Effort')}
                        stops={dial.stops}
                        value={dial.shown?.value}
                        wide={wide}
                        held={held(effort)}
                        onOpen={() => (held(effort) ? setHint(between) : setWide(true))}
                        onPick={(value) => {
                          tick()
                          setHint(say('Higher thinks longer and uses more of your plan'))
                          if (value !== effort.value) change(effort, value)
                          narrows.current = setTimeout(() => setWide(false), 240)
                        }}
                      />
                    )}
                    {selects.map((o) => (
                      <Setting key={o.id} icon="sliders-horizontal" name={o.name}>
                        <Pill
                          icon="unfold-more"
                          name={o.choices!.find((c) => c.value === o.value)?.name ?? ''}
                          dim={held(o)}
                          onPress={() => {
                            if (held(o)) return setHint(between)
                            // Two or three values: a tap goes to the next one.
                            const all = o.choices!
                            const next =
                              all[(all.findIndex((c) => c.value === o.value) + 1) % all.length]!
                            tick()
                            setHint(next.description ?? o.description ?? null)
                            change(o, next.value)
                          }}
                        />
                      </Setting>
                    ))}
                    {switches.map((o) => (
                      <Setting
                        key={o.id}
                        icon={
                          /ultra/i.test(o.id + o.name)
                            ? 'workflow-square-03'
                            : /fast/i.test(o.id + o.name)
                              ? 'flash'
                              : 'sliders-horizontal'
                        }
                        name={o.name}
                        lit={/ultra/i.test(o.id + o.name) && o.value === true}
                      >
                        <View style={held(o) && { opacity: 0.45 }}>
                          <Switch
                            small
                            on={o.value === true}
                            label={o.name}
                            onChange={(on) => {
                              if (held(o)) return setHint(between)
                              setHint(o.description ?? null)
                              change(o, on)
                            }}
                          />
                        </View>
                      </Setting>
                    ))}
                  </View>
                )}
              </ScrollView>
            )}
          </>
        )}
        <View style={[railed.foot, { borderColor: t.line2 }]}>
          <T lines={1} style={{ fontSize: 13, lineHeight: 17, color: t.ink3 }}>
            {foot()}
          </T>
        </View>
      </>
    </Railed>
  )
}

/** The roles of the computer, each with the agent and the model it suggests. */
function RoleList({
  list,
  role,
  play,
  agents,
  close,
}: Roles & { agents: AgentStatus[]; close: () => void }) {
  const t = useTheme()
  return (
    <>
      <Handle>
        <View style={railed.head}>
          <View style={[railed.line, { flex: 1, height: 36 }]}>
            <T style={[railed.name, { color: t.ink }]}>{say('Roles')}</T>
            <T style={{ fontSize: 15, color: t.ink3 }}>{list.length}</T>
          </View>
        </View>
      </Handle>
      <ScrollView showsVerticalScrollIndicator={false}>
        {list.map((r) => {
          const on = r.ref === role?.ref
          const { agent, model, effort } = r.suggests
          const by = agents.find((a) => a.id === agent || a.harnessId === agent)?.name ?? agent
          return (
            <RowPress
              key={r.ref}
              accessibilityState={{ selected: on }}
              onPress={() => {
                tick()
                play(on ? null : r)
                close()
              }}
              style={styles.role}
            >
              <Icon name="user" size={18} color={t.ink2} />
              <View style={{ flex: 1 }}>
                <T
                  lines={1}
                  style={{ fontSize: 16, lineHeight: 20, fontWeight: '500', color: t.ink }}
                >
                  {r.title}
                </T>
                <T lines={1} style={{ fontSize: 12, lineHeight: 15, color: t.ink3 }}>
                  {[by, model, effort].filter(Boolean).join(' · ') ||
                    say('Keeps the session’s model')}
                </T>
              </View>
              {on && <Icon name="check" size={14} color={t.blue} />}
            </RowPress>
          )
        })}
      </ScrollView>
    </>
  )
}

/** "Claude Max" is Max beside the agent's name. */
const planOf = (item?: AgentStatus) =>
  item?.account?.kind === 'account'
    ? [item.account.label.replace(/^(claude|chatgpt|google|openai)\s+/i, ''), item.account.tier]
        .filter(Boolean)
        .join(' ')
    : item?.account?.label

/** Style parts of Reanimated's, which move a change of theirs by themselves. */
const swaps: CSSStyle<ViewStyle> = {
  transitionProperty: ['opacity', 'transform'],
  transitionDuration: 240,
}
const slides: CSSStyle<ViewStyle> = {
  transitionProperty: ['left', 'width'],
  transitionDuration: 200,
}
const PITCH = 37.5
function Columns() {
  const t = useTheme()
  return (
    <View style={{ flexDirection: 'row', marginRight: -4 }}>
      {(['Speed', 'Quality', 'Cost'] as const).map((name) => (
        <T
          key={name}
          lines={1}
          style={{ width: PITCH, fontSize: 10, lineHeight: 13, textAlign: 'center', color: t.ink3 }}
        >
          {say(name)}
        </T>
      ))}
    </View>
  )
}
/** A model's speed, quality and cost, five small bars each. */
function Pips({ rating, lit }: { rating: Rating; lit: boolean }) {
  const t = useTheme()
  return (
    <View
      accessibilityLabel={say('Speed {speed}, quality {quality}, cost {cost} of 5', { ...rating })}
      style={{ flexDirection: 'row', gap: 8 }}
    >
      {[rating.speed, rating.quality, rating.cost].map((level, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 1.5 }}>
          {[1, 2, 3, 4, 5].map((step) => (
            <View
              key={step}
              style={[
                styles.pip,
                { backgroundColor: step <= level ? (lit ? t.blue : t.pip) : t.line },
              ]}
            />
          ))}
        </View>
      ))}
    </View>
  )
}

function Setting({
  icon,
  name,
  lit,
  children,
}: {
  icon: IconName
  name: string
  lit?: boolean
  children: ReactNode
}) {
  const t = useTheme()
  return (
    <View style={styles.setting}>
      <View style={{ width: 18, marginRight: 3 }}>
        <Icon name={icon} size={17} color={t.ink2} />
      </View>
      <T lines={1} style={{ flex: 1, fontSize: 15, color: lit ? t.blue : t.ink }}>
        {name}
      </T>
      {children}
    </View>
  )
}
function Pill({
  icon,
  name,
  dim,
  onPress,
}: {
  icon: IconName
  name: string
  dim?: boolean
  onPress: () => void
}) {
  const t = useTheme()
  return (
    <Press
      hitSlop={7}
      onPress={onPress}
      style={[styles.pill, { backgroundColor: t.idle }, dim && { opacity: 0.45 }]}
    >
      <Icon name={icon} size={11} color={t.ink3} />
      <T style={{ fontSize: 15, color: t.ink }}>{name}</T>
    </Press>
  )
}

/** One line that says the level; touched, it opens into all of them in the same place. */
function Effort({
  name,
  stops,
  value,
  wide,
  held,
  onOpen,
  onPick,
}: {
  name: string
  stops: { value: string; name: string }[]
  value?: string
  wide: boolean
  held: boolean
  onOpen: () => void
  onPick: (value: string) => void
}) {
  const t = useTheme()
  const [width, setWidth] = useState(0)
  const at = Math.max(
    0,
    stops.findIndex((s) => s.value === value),
  )
  const one = width ? (width - 4) / stops.length : 0
  return (
    <View style={{ height: 41 }}>
      <Animated.View
        pointerEvents={wide ? 'none' : 'auto'}
        style={[StyleSheet.absoluteFill, swaps, { opacity: wide ? 0 : 1 }]}
      >
        <Pressable onPress={onOpen}>
          <Setting icon="bulb" name={name}>
            <Pill icon="chevron-left" name={stops[at]?.name ?? ''} dim={held} onPress={onOpen} />
          </Setting>
        </Pressable>
      </Animated.View>
      <Animated.View
        pointerEvents={wide ? 'auto' : 'none'}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={[
          styles.levels,
          swaps,
          {
            backgroundColor: t.sub,
            opacity: wide ? 1 : 0,
            transform: [{ scaleX: wide ? 1 : 0.9 }],
          },
        ]}
      >
        <Animated.View
          style={[
            styles.thumb,
            slides,
            {
              width: one,
              left: 2 + one * at,
              backgroundColor: t.thumb,
              boxShadow: '0 1px 2px rgba(0,0,0,0.1)',
            },
          ]}
        />
        {stops.map((s) => (
          <Pressable
            key={s.value}
            accessibilityRole="button"
            accessibilityState={{ selected: s.value === value }}
            onPress={() => onPick(s.value)}
            style={styles.level}
          >
            <T
              lines={1}
              style={{
                fontSize: s.name.length > 8 ? 11.5 : 13,
                fontWeight: '500',
                color: s.value === value ? t.ink : t.ink2,
              }}
            >
              {s.name}
            </T>
          </Pressable>
        ))}
      </Animated.View>
    </View>
  )
}

function Empty({ agentId, title, children }: { agentId: string; title: string; children: string }) {
  const t = useTheme()
  return (
    <View style={styles.empty}>
      <AgentMark agentId={agentId} size={34} />
      <T style={{ marginTop: 12, fontSize: 15, lineHeight: 19, fontWeight: '600', color: t.ink }}>
        {title}
      </T>
      <T style={{ marginTop: 3, fontSize: 13, lineHeight: 18, textAlign: 'center', color: t.ink3 }}>
        {children}
      </T>
    </View>
  )
}

const styles = StyleSheet.create({
  cut: { width: 26, height: StyleSheet.hairlineWidth, marginVertical: 3, alignSelf: 'center' },
  role: {
    minHeight: 46,
    gap: 10,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
  },
  tag: { fontSize: 12, fontWeight: '500' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  model: {
    minHeight: 44,
    gap: 8,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
  },
  pip: { width: 4.7, height: 4, borderRadius: 1 },
  setting: {
    height: 41,
    gap: 6,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
  },
  settings: { paddingVertical: 1.5, borderTopWidth: StyleSheet.hairlineWidth },
  pill: {
    height: 30,
    gap: 6,
    paddingLeft: 9,
    paddingRight: 11,
    borderRadius: 9,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
  },
  levels: {
    position: 'absolute',
    left: 12,
    right: 12,
    top: 4.5,
    height: 32,
    padding: 2,
    borderRadius: 11,
    borderCurve: 'continuous',
    flexDirection: 'row',
  },
  thumb: {
    position: 'absolute',
    top: 2,
    height: 28,
    borderRadius: 9,
    borderCurve: 'continuous',
  },
  level: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: {
    flex: 1,
    paddingHorizontal: 20,
    paddingBottom: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
