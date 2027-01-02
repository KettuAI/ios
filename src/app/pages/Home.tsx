import { useMemo, useState, type ReactNode } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import {
  doing,
  endedWhen,
  farOf,
  folderOf,
  homeOf,
  outcome,
  projectName,
  titleOf,
  type Place,
} from '@/core/home'
import { askOf, respond, useAsksOf } from '@/core/net/asks'
import { nameOf, useHosts, wake } from '@/core/net/hosts'
import { readLists, useLists } from '@/core/net/lists'
import { BotFace } from '@/design/BotFace'
import { Fold } from '@/design/Fold'
import { Icon } from '@/design/Icon'
import { AgentPlate, Dot, Dots, Drawing, Press, RowPress, T, thump } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { navigation, openSession } from '../nav'
import { setTab, useEdges, usePlace } from '../place'

/** More than this belongs on the page of messages. */
const NEWS = 20

/** What needs the user, what is under way, and what came of the rest. */
export function Home() {
  const t = useTheme()
  const { top, bottom } = useEdges()
  const { hosts, connections, ready } = useHosts()
  const all = useLists()
  const only = usePlace((s) => s.only)
  const [pulling, setPulling] = useState(false)
  const home = useMemo(() => homeOf(all, only), [all, only])
  const shown = hosts.filter((h) => !only || h.id === only)
  const known = shown.some((h) => all[h.id])
  const online = shown.filter((h) => connections[h.id]?.state === 'online')
  // One that is simply switched off is no news; one that was lost is, and so is having none at all.
  const lost =
    shown.find((h) => connections[h.id]?.lost) ??
    (online.length === 0
      ? shown.find((h) => ['offline', 'stopped'].includes(connections[h.id]?.state ?? ''))
      : undefined)

  const refresh = async () => {
    setPulling(true)
    wake()
    await Promise.all(online.map((h) => readLists(h.id)))
    setPulling(false)
  }
  const body = () => {
    if (!ready) return null
    if (!hosts.length && !known && !home.running.length) return <NoComputer />
    if (!known && !lost) return <Connecting name={shown[0] ? nameOf(shown[0]) : ''} />
    return (
      <>
        {lost && <Lost name={nameOf(lost)} />}
        {home.asks.length ? (
          <>
            <Section name={say('Needs you')} count={home.asks.length} fox />
            <View style={[styles.asks, { backgroundColor: t.card, borderColor: t.line2 }]}>
              {home.asks.map((place, i) => (
                <AskRow key={`${place.hostId}/${place.session.id}`} place={place} first={i === 0} />
              ))}
            </View>
          </>
        ) : (
          known && <Calm />
        )}
        {home.running.length > 0 && (
          <>
            <Section name={say('In progress')} count={home.running.length} />
            {home.running.map((place) => (
              <Line key={`${place.hostId}/${place.session.id}`} place={place} sub={doing(place)}>
                <End text={farOf(place)} />
                <Dots />
              </Line>
            ))}
          </>
        )}
        {home.news.length > 0 && (
          <>
            <Section name={say('New results')} count={home.news.length} />
            {home.news.slice(0, NEWS).map((place) => (
              <Line
                key={`${place.hostId}/${place.session.id}`}
                place={place}
                sub={outcome(place)}
                bad={place.session.attention === 'error'}
              >
                <End text={endedWhen(place)} />
                <Dot />
              </Line>
            ))}
          </>
        )}
      </>
    )
  }
  return (
    <ScrollView
      contentContainerStyle={{ paddingTop: top, paddingBottom: bottom + 8 }}
      scrollIndicatorInsets={{ top: top - 50, bottom }}
      refreshControl={
        <RefreshControl
          refreshing={pulling}
          onRefresh={() => void refresh()}
          progressViewOffset={top - 20}
          colors={[t.ink2]}
          progressBackgroundColor={t.card}
        />
      }
    >
      {body()}
    </ScrollView>
  )
}

function Section({ name, count, fox }: { name: string; count: number; fox?: boolean }) {
  const t = useTheme()
  return (
    <View style={styles.section}>
      <T style={[styles.sectionName, { color: fox ? t.foxInk : t.ink2 }]}>{name}</T>
      <T style={[styles.sectionName, { color: fox ? t.foxInk : t.ink3 }]}>{count}</T>
    </View>
  )
}
function End({ text }: { text: string }) {
  const t = useTheme()
  return text ? <T style={[styles.end, { color: t.ink3 }]}>{text}</T> : null
}
function Face({ place }: { place: Place }) {
  return place.bot ? (
    <BotFace hostId={place.hostId} bot={place.bot} size={34} />
  ) : (
    <AgentPlate agentId={place.session.agentId} />
  )
}

/** One session in two lines: what it is about, and where it stands. */
function Line({
  place,
  sub,
  bad,
  children,
}: {
  place: Place
  sub: string
  bad?: boolean
  children: ReactNode
}) {
  const t = useTheme()
  const project = place.bot ? '' : projectName(place)
  return (
    <RowPress onPress={() => openSession(place.hostId, place.session.id)} style={styles.line}>
      <Face place={place} />
      <View style={styles.grow}>
        <View style={styles.names}>
          <T lines={1} style={[styles.title, { color: t.ink }]}>
            {titleOf(place)}
          </T>
          {!!project && (
            <T lines={1} style={[styles.project, { color: t.ink3 }]}>
              {project}
            </T>
          )}
        </View>
        <T lines={1} style={[styles.sub, { color: bad ? t.badInk : t.ink2 }]}>
          {sub}
        </T>
      </View>
      <View style={styles.ends}>{children}</View>
    </RowPress>
  )
}

/** Who waits and for what. A plain yes or no is said right here; the rest is looked at first. */
function AskRow({ place, first }: { place: Place; first: boolean }) {
  const t = useTheme()
  const { hostId, session } = place
  const entries = useAsksOf(hostId, session.id, `${session.permissionCount}/${session.updatedAt}`)
  const [answered, setAnswered] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const ask = entries?.[0] && askOf(entries[0], folderOf(session))
  const open = () => openSession(hostId, session.id)
  const quick = ask?.quick
  const answer = (optionId: string) => {
    if (!quick) return
    thump()
    setFailed(false)
    setAnswered(quick.requestId)
    respond(hostId, session.id, quick.requestId, { optionId }).catch(() => {
      setAnswered(null)
      setFailed(true)
    })
  }
  const more = (entries?.length ?? 1) - 1
  const pill =
    ask?.kind === 'question'
      ? { name: say('Choose'), ground: t.blueBg, ink: t.blue }
      : ask?.warning
        ? { name: say('Review'), ground: t.warnBg, ink: t.warnInk }
        : { name: say('Review'), ground: t.blueBg, ink: t.blue }
  return (
    <Fold open={!answered || answered !== quick?.requestId}>
      {!first && <View style={[styles.rule, { backgroundColor: t.line }]} />}
      <RowPress onPress={open} style={styles.ask}>
        <Face place={place} />
        <View style={styles.grow}>
          <T lines={1} style={[styles.askTitle, { color: t.ink }]}>
            {titleOf(place)}
          </T>
          <T lines={1} style={[styles.askSub, { color: failed ? t.badInk : t.ink2 }]}>
            {failed
              ? say('The answer did not get through')
              : (ask?.text ?? say('It waits for you'))}
            {!failed && !!ask?.warning && <T style={{ color: t.warnInk }}>{` · ${ask.warning}`}</T>}
            {!failed && more > 0 && ` · ${say('{n} more', { n: more })}`}
          </T>
        </View>
        {quick ? (
          <View style={styles.quick}>
            <Press
              hitSlop={4}
              accessibilityLabel={say('Reject')}
              onPress={() => answer(quick.no)}
              style={[styles.round, { backgroundColor: t.badBg }]}
            >
              <Icon name="close" size={17} color={t.badInk} />
            </Press>
            <Press
              hitSlop={4}
              accessibilityLabel={say('Allow')}
              onPress={() => answer(quick.yes)}
              style={[styles.round, { backgroundColor: t.okBg }]}
            >
              <Icon name="check" size={18} color={t.okInk} />
            </Press>
          </View>
        ) : (
          <Press onPress={open} style={[styles.pill, { backgroundColor: pill.ground }]}>
            <T style={[styles.pillName, { color: pill.ink }]}>{pill.name}</T>
          </Press>
        )}
      </RowPress>
    </Fold>
  )
}

function Calm() {
  const t = useTheme()
  return (
    <View style={[styles.calm, { backgroundColor: t.sub }]}>
      <Icon name="check-circle" size={19} color={t.ok} />
      <T style={{ fontSize: 14.5, color: t.ink2 }}>{say('Nothing needs you')}</T>
    </View>
  )
}
function Lost({ name }: { name: string }) {
  const t = useTheme()
  return (
    <Press
      dip={0.98}
      onPress={() => setTab('computers')}
      style={[styles.lost, { backgroundColor: t.warnBg }]}
    >
      <Icon name="wifi-off-01" size={17} color={t.warnInk} />
      <T lines={1} style={{ flex: 1, fontSize: 14.5, color: t.warnInk }}>
        {say('{name} is not connected', { name })}
      </T>
      <Icon name="chevron-right" size={15} color={t.warnInk} />
    </Press>
  )
}
export function NoComputer() {
  const t = useTheme()
  return (
    <View style={styles.none}>
      <Drawing name="fox" size={88} />
      <T style={[styles.noneTitle, { color: t.ink }]}>{say('No computer yet')}</T>
      <T style={[styles.noneText, { color: t.ink2 }]}>
        {say('Agents work on your computer, so connect it first.')}
      </T>
      <Press
        onPress={() => navigation.navigate('Pair')}
        style={[styles.add, { backgroundColor: t.blueBg }]}
      >
        <Icon name="plus" size={18} color={t.blue} />
        <T style={{ fontSize: 16, fontWeight: '600', color: t.blue }}>{say('Add a computer')}</T>
      </Press>
    </View>
  )
}

const breathe = { '50%': { opacity: 0.45 } }
const widths = [
  [46, 72],
  [38, 58],
  [52, 66],
  [34, 61],
  [44, 54],
  [49, 70],
] as const
/** The shape of what is coming, until the computer has said what it has. */
function Connecting({ name }: { name: string }) {
  const t = useTheme()
  const bar = (width: number, height: number) => (
    <View style={{ width: `${width}%`, height, borderRadius: 6, backgroundColor: t.sub2 }} />
  )
  return (
    <>
      <View style={styles.connecting}>
        <Dots />
        <T style={{ fontSize: 14, color: t.ink2 }}>{say('Connecting to {name}', { name })}</T>
      </View>
      <Animated.View
        style={{
          animationName: breathe,
          animationDuration: 1600,
          animationIterationCount: 'infinite',
        }}
      >
        {widths.map(([a, b]) => (
          <View key={a} style={styles.ghost}>
            <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: t.sub2 }} />
            <View style={{ flex: 1, gap: 8 }}>
              {bar(a, 11)}
              {bar(b, 9)}
            </View>
          </View>
        ))}
      </Animated.View>
    </>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  section: {
    height: 30,
    paddingHorizontal: 20,
    gap: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  sectionName: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  asks: {
    marginHorizontal: 16,
    marginBottom: 4,
    borderRadius: 22,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  ask: {
    height: 55,
    paddingLeft: 12,
    paddingRight: 10,
    gap: 11,
    flexDirection: 'row',
    alignItems: 'center',
  },
  askTitle: { fontSize: 15.5, lineHeight: 21, fontWeight: '500' },
  askSub: { fontSize: 13, lineHeight: 17 },
  rule: {
    position: 'absolute',
    zIndex: 1,
    left: 57,
    right: 0,
    top: 0,
    height: StyleSheet.hairlineWidth,
  },
  quick: { flexDirection: 'row', gap: 8 },
  round: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: { height: 34, borderRadius: 17, paddingHorizontal: 14, justifyContent: 'center' },
  pillName: { fontSize: 14, fontWeight: '600' },
  line: {
    minHeight: 52,
    paddingVertical: 4,
    paddingHorizontal: 20,
    gap: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  names: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  title: { flexShrink: 1, fontSize: 16, lineHeight: 22, fontWeight: '500' },
  project: { maxWidth: '45%', fontSize: 12.5, lineHeight: 22 },
  sub: { fontSize: 13, lineHeight: 18 },
  ends: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  end: { fontSize: 13, fontVariant: ['tabular-nums'] },
  calm: {
    height: 44,
    marginTop: 8,
    marginBottom: 6,
    marginHorizontal: 16,
    paddingHorizontal: 16,
    gap: 10,
    borderRadius: 15,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
  },
  lost: {
    height: 42,
    marginTop: 7,
    marginBottom: 3,
    marginHorizontal: 16,
    paddingLeft: 14,
    paddingRight: 12,
    gap: 10,
    borderRadius: 15,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
  },
  none: { alignItems: 'center', paddingTop: 70, paddingHorizontal: 32 },
  noneTitle: { marginTop: 14, fontSize: 20, lineHeight: 28, fontWeight: '600' },
  noneText: { marginTop: 6, marginBottom: 20, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  add: {
    height: 46,
    width: 250,
    gap: 7,
    borderRadius: 23,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  connecting: {
    paddingTop: 6,
    paddingBottom: 12,
    paddingHorizontal: 20,
    gap: 9,
    flexDirection: 'row',
    alignItems: 'center',
  },
  ghost: { height: 54, paddingHorizontal: 20, gap: 12, flexDirection: 'row', alignItems: 'center' },
})
