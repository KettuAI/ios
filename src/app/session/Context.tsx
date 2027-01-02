import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ScrollView, StyleSheet, View, type ColorValue, type ViewStyle } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { cubicBezier, type CSSStyle } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import type { AgentStatus, PlanLimit } from '@shared/agent-host'
import type { ContextEstimates } from '@shared/context'
import type { SessionMcpServer } from '@shared/mcp-insight'
import { cacheHitShare } from '@shared/model-requests'
import { displaySpeed, tokensPerSecond, type OutputSpeed } from '@shared/output-speed'
import { limitsHoldingModel, showsPlanLimitsForAccount } from '@shared/plan-limits'
import {
  authoritativeExpiry,
  cacheExpiry,
  cacheHitOf,
  turnCacheHitOf,
  type KnownExpiry,
} from '@shared/prompt-cache'
import type { SessionView, UserContent } from '@shared/thread'
import {
  countOf,
  estimatesOf,
  fillOf,
  partsOf,
  shareOf,
  useReport,
  type Part,
} from '@/core/context'
import { groupsOf, usedNow } from '@/core/limits'
import { levelOf } from '@/core/models'
import { request } from '@/core/net/hosts'
import { useHostLists } from '@/core/net/lists'
import { isRunning, sendMessage, useReplica } from '@/core/net/threads'
import { chosen } from '@/core/options'
import { setPrefs, usePrefs } from '@/core/prefs'
import { Fold } from '@/design/Fold'
import { Icon } from '@/design/Icon'
import { AgentMark, Press, RowPress, T, tick } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { Water } from '@/design/Water'
import { t as say } from '@/i18n'
import { brief, countdown, measure, money } from '@/i18n/number'
import { until, useNow, when } from '@/i18n/time'

/** What fills a session's context and what it has used, as a drawer. */
export const showContext = (hostId: string, sessionId: string, requests: () => void) =>
  showSheet((close) => <Context {...{ hostId, sessionId, requests, close }} />, { scrolls: true })

function Context({
  hostId,
  sessionId,
  requests,
  close,
}: {
  hostId: string
  sessionId: string
  requests: () => void
  close: () => void
}) {
  const t = useTheme()
  const { bottom } = useSafeAreaInsets()
  const { state, clock } = useReplica(hostId, sessionId)
  const view = state?.session
  const agent = useHostLists(hostId).agents.find((a) => a.id === view?.agentId)
  const agentId = view?.agentId
  useEffect(() => {
    if (agentId) void request(hostId, 'agents.refreshLimits', { agentId }).catch(() => undefined)
  }, [hostId, agentId])
  if (!view) return null
  const model = view.config.find((o) => o.category === 'model')
  const limits = agent?.limits ?? []
  return (
    <>
      <SheetHead
        title={say('Context')}
        beside={
          model && (
            <View style={styles.model}>
              <AgentMark agentId={view.agentId} size={15} />
              <T lines={1} style={[styles.modelName, { color: t.ink2 }]}>
                {chosen(model)}
                <T style={{ color: t.ink3, fontWeight: '400' }}> {levelOf(view.config)}</T>
              </T>
            </View>
          )
        }
        close={close}
      />
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingBottom: Math.max(bottom, 12) + 8 }}
      >
        <Filled {...{ hostId, view, agent, close }} />
        <Totals view={view} />
        <Cache view={view} agent={agent} clock={clock} />
        {view.speed && <Speed speed={view.speed} />}
        <Servers hostId={hostId} view={view} />
        <Section>
          <RowPress
            onPress={() => {
              close()
              setTimeout(requests, 260)
            }}
            style={styles.line}
          >
            <T style={[styles.name, { color: t.ink }]}>{say('Every request')}</T>
            <Icon name="chevron-right" size={16} color={t.ink3} />
          </RowPress>
        </Section>
        {limits.length > 0 && showsPlanLimitsForAccount(agent?.account ?? null, limits) && (
          <Limits
            limits={limits}
            holding={limitsHoldingModel(limits, model)}
            plan={[agent?.account?.label, agent?.account?.tier].filter(Boolean).join(' ')}
          />
        )}
      </ScrollView>
    </>
  )
}

// ---- what the sections are made of
function Section({ children }: { children: ReactNode }) {
  const t = useTheme()
  return <View style={[styles.section, { borderColor: t.line }]}>{children}</View>
}
const turns: CSSStyle<ViewStyle> = {
  transitionProperty: 'transform',
  transitionDuration: 340,
  transitionTimingFunction: cubicBezier(0.22, 1, 0.36, 1),
}
function Chevron({ open, size = 16, color }: { open: boolean; size?: number; color?: ColorValue }) {
  const t = useTheme()
  return (
    <Animated.View style={[turns, { transform: [{ rotate: open ? '180deg' : '0deg' }] }]}>
      <Icon name="chevron-down" size={size} color={(color as string) ?? t.ink3} />
    </Animated.View>
  )
}
/** A line that opens to what is behind it. */
function Line({
  name,
  count,
  dot,
  value,
  children,
}: {
  name: string
  count?: number
  /** Something in it needs a look. */
  dot?: ColorValue
  value?: string
  children: ReactNode
}) {
  const t = useTheme()
  const [open, setOpen] = useState(false)
  return (
    <Section>
      <RowPress
        accessibilityState={{ expanded: open }}
        onPress={() => {
          tick()
          setOpen(!open)
        }}
        style={styles.line}
      >
        <View style={styles.names}>
          <T style={[styles.name, { flex: 0, color: t.ink }]}>{name}</T>
          {count !== undefined && <T style={{ fontSize: 14, color: t.ink3 }}>{count}</T>}
          {dot && !open && <View style={[styles.dot, { backgroundColor: dot }]} />}
        </View>
        {value && <T style={[styles.value, { color: t.ink2 }]}>{value}</T>}
        <Chevron open={open} />
      </RowPress>
      <Fold open={open}>{children}</Fold>
    </Section>
  )
}
/** Names and their figures, one to a line. */
function Figures({ rows, rule }: { rows: [string, string | null][]; rule?: boolean }) {
  const t = useTheme()
  const shown = rows.filter(([, value]) => value !== null)
  if (!shown.length) return null
  return (
    <View style={rule && [styles.figures, { borderColor: t.line }]}>
      {shown.map(([name, value]) => (
        <View key={name} style={styles.figure}>
          <T style={{ fontSize: 14, color: t.ink2 }}>{name}</T>
          <T style={[styles.number, { fontSize: 14, color: t.ink }]}>{value}</T>
        </View>
      ))}
    </View>
  )
}
function Note({ children }: { children: ReactNode }) {
  const t = useTheme()
  return <T style={[styles.note, { color: t.ink3 }]}>{children}</T>
}
const hit = (share: number | null) => (share === null ? '—' : `${Math.round(share * 100)}%`)

// ---- what fills the context
/** The striped look of the room that is kept free. */
function Stripes({ width, height }: { width: number; height: number }) {
  const t = useTheme()
  const lines = Array.from(
    { length: Math.ceil((width + height) / 5.6) + 1 },
    (_, i) => `M${i * 5.6 - height} ${height}L${i * 5.6} 0`,
  )
  return (
    <Svg width={width} height={height}>
      <Path d={lines.join('')} stroke={t.parts[6]} strokeWidth={2} />
    </Svg>
  )
}
function Swatch({ part }: { part: Part }) {
  const t = useTheme()
  if (part.color === 'kept')
    return (
      <View style={styles.swatch}>
        <Stripes width={9} height={9} />
      </View>
    )
  return <View style={[styles.swatch, { backgroundColor: t.parts[part.color] }]} />
}
/** The context as a bar of its parts. A finger on it tells which one it is on. */
function Bar({
  parts,
  used,
  size,
  held,
  onHold,
}: {
  parts?: Part[]
  used: number
  size: number
  held: number | null
  onHold: (at: number | null) => void
}) {
  const t = useTheme()
  const [wide, setWide] = useState(0)
  const all = parts ?? []
  const whole = Math.max(
    size,
    all.reduce((n, p) => n + p.tokens, 0),
  )
  const ends = all.map((_, i) => all.slice(0, i + 1).reduce((n, p) => n + p.tokens, 0) / whole)
  const look = (x: number) => {
    const at = ends.findIndex((end) => x <= Math.max(end * wide, 3))
    if (at !== held) {
      tick()
      onHold(at < 0 ? null : at)
    }
  }
  const slide = Gesture.Pan()
    .enabled(all.length > 0)
    .runOnJS(true)
    .activeOffsetX([-4, 4])
    .failOffsetY([-10, 10])
    .onBegin((e) => look(e.x))
    .onUpdate((e) => look(e.x))
    .onFinalize(() => onHold(null))
  return (
    <GestureDetector gesture={slide}>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={say('Context')}
        accessibilityValue={{ min: 0, max: 100, now: size ? Math.round((used / size) * 100) : 0 }}
        onLayout={(e) => setWide(e.nativeEvent.layout.width)}
        style={styles.bar}
      >
        <View style={[styles.track, { backgroundColor: t.sub2 }]}>
          {parts
            ? all.map((part, i) => (
                <View
                  key={part.name}
                  style={{
                    minWidth: 3,
                    width: `${(part.tokens / whole) * 100}%`,
                    opacity: held === null || held === i ? 1 : 0.28,
                    overflow: 'hidden',
                    backgroundColor: part.color === 'kept' ? t.clear : t.parts[part.color],
                  }}
                >
                  {part.color === 'kept' && <Stripes width={wide} height={8} />}
                </View>
              ))
            : size > 0 && (
                <View
                  style={{
                    width: `${Math.min(100, (used / size) * 100)}%`,
                    backgroundColor: t.ink3,
                  }}
                />
              )}
        </View>
      </View>
    </GestureDetector>
  )
}
function Filled({
  hostId,
  view,
  agent,
  close,
}: {
  hostId: string
  view: SessionView
  agent?: AgentStatus
  close: () => void
}) {
  const t = useTheme()
  const [open, setOpen] = useState(false)
  const [held, setHeld] = useState<number | null>(null)
  const can = agent?.capabilities
  const report = useReport(hostId, view, { reports: !!can?.context, live: !!can?.liveContext })
  const usage = view.usage
  if (!usage) return null
  const breakdown = usage.pending ? null : report?.breakdown
  const parts = breakdown ? partsOf(breakdown) : undefined
  const fill = fillOf(usage, parts)
  const on = held === null ? undefined : parts?.[held]
  const compacts = view.commands.some((c) => c.name === 'compact')
  const estimates = !parts && !usage.pending && !!can?.contextEstimates
  const more = !!parts?.length || estimates || compacts
  const at = usage.autoCompactWindow
  const tone = fill.percent >= 95 ? t.badInk : fill.percent >= 80 ? t.warnInk : t.ink2
  return (
    <View style={styles.filled}>
      <Bar
        parts={parts}
        used={usage.pending ? 0 : fill.used}
        size={fill.size}
        held={held}
        onHold={setHeld}
      />
      <View style={styles.sum}>
        {on ? (
          <>
            <Swatch part={on} />
            <T lines={1} style={[styles.sumText, { flexShrink: 1, color: t.ink }]}>
              {on.name}
            </T>
            <T style={[styles.sumText, { flex: 1, color: t.ink2 }]}>
              {brief(on.tokens)} · {shareOf(on.tokens, fill.size)}
            </T>
          </>
        ) : (
          <T lines={1} style={[styles.sumText, { flex: 1, color: t.ink2 }]}>
            <T style={{ fontWeight: '600', color: t.ink }}>
              {usage.pending ? '—' : fill.size ? `${fill.percent}%` : brief(fill.used)}
            </T>
            <T style={{ color: t.ink3 }}>{'  ·  '}</T>
            {!fill.size
              ? say('Window size unknown')
              : usage.pending
                ? say('of {n} tokens', { n: brief(fill.size) })
                : `${brief(fill.used)} / ${brief(fill.size)}`}
          </T>
        )}
        {more ? (
          <Press
            accessibilityState={{ expanded: open }}
            hitSlop={8}
            onPress={() => {
              tick()
              setOpen(!open)
            }}
            style={styles.details}
          >
            <T style={[styles.sumText, { fontWeight: '500', color: t.ink }]}>
              {say(open ? 'Hide' : 'Details')}
            </T>
            <Chevron open={open} size={15} color={t.ink} />
          </Press>
        ) : (
          fill.size > 0 &&
          !usage.pending && (
            <T style={[styles.sumText, { color: tone }]}>
              {fill.left > 0
                ? say('{n} free', { n: brief(fill.left) })
                : say('The context is full')}
            </T>
          )
        )}
      </View>
      {usage.pending && (
        <Note>{say('Counted again with the next reply, now that it is smaller.')}</Note>
      )}
      {at !== undefined && <Note>{say('Auto-compacts at {n}', { n: brief(at) })}</Note>}
      <Fold open={open && more}>
        {parts && (
          <View style={[styles.parts, { borderColor: t.line }]}>
            {parts.map((part) => (
              <PartRow key={part.name} part={part} size={fill.size} />
            ))}
            {report?.error && <Note>{say('This is the last reading; a newer one failed.')}</Note>}
          </View>
        )}
        {estimates && <Estimates hostId={hostId} view={view} name={agent?.name ?? view.agentId} />}
        {compacts && (
          <Press
            onPress={() => {
              close()
              const content: UserContent[] = [{ type: 'text', text: '/compact' }]
              void sendMessage(hostId, view.id, content).then(
                () =>
                  toast(
                    say(isRunning(view) ? 'Compacts after this turn' : 'Compacting the context'),
                  ),
                failed(say('That did not work')),
              )
            }}
            style={[styles.compact, { backgroundColor: t.sub }]}
          >
            <Icon name="arrow-shrink-02" size={17} color={t.ink} />
            <T style={{ fontSize: 15, fontWeight: '500', color: t.ink }}>{say('Compact now')}</T>
          </Press>
        )}
      </Fold>
    </View>
  )
}
/** One part of the context; where the agent lists what is in it, it opens to that. */
function PartRow({ part, size }: { part: Part; size: number }) {
  const t = useTheme()
  const [open, setOpen] = useState(false)
  const { items } = part
  return (
    <>
      <Press
        dip={1}
        disabled={!items}
        accessibilityState={items && { expanded: open }}
        onPress={() => {
          tick()
          setOpen(!open)
        }}
        style={styles.part}
      >
        <Swatch part={part} />
        <View style={[styles.names, { gap: 4 }]}>
          <T lines={1} style={{ flexShrink: 1, fontSize: 15, color: t.ink }}>
            {part.name}
          </T>
          {items && <Chevron open={open} size={14} />}
        </View>
        {size > 0 && (
          <T style={[styles.number, { fontSize: 13, color: t.ink3 }]}>
            {shareOf(part.tokens, size)}
          </T>
        )}
        <T style={[styles.number, styles.tokens, { color: t.ink2 }]}>{brief(part.tokens)}</T>
      </Press>
      {items && (
        <Fold open={open}>
          <View style={{ paddingBottom: 6 }}>
            {items.length === 0 && <Note>{say('Nothing in it')}</Note>}
            {items.map(({ name, tokens }, i) => (
              <View key={i} style={styles.item}>
                <T lines={1} cut="middle" style={{ flex: 1, fontSize: 13.5, color: t.ink2 }}>
                  {name}
                </T>
                <T style={[styles.number, { fontSize: 13.5, color: t.ink3 }]}>
                  {countOf(tokens) === null ? tokens : brief(countOf(tokens)!)}
                </T>
              </View>
            ))}
          </View>
        </Fold>
      )}
    </>
  )
}
/** For an agent that does not say what fills its context: how large what it can load is. */
function Estimates({ hostId, view, name }: { hostId: string; view: SessionView; name: string }) {
  const [found, setFound] = useState<ContextEstimates | null>()
  useEffect(() => {
    estimatesOf(hostId, view.id).then(setFound, () => setFound(null))
  }, [hostId, view.id])
  const kinds = [
    [say('Skills'), found?.skills],
    [say('MCP tools'), found?.mcpServers],
  ] as const
  const parts = kinds.flatMap(([kind, list]): Part[] =>
    list?.length
      ? [
          {
            name: kind,
            tokens: list.reduce((n, d) => n + (d.tokens ?? 0), 0),
            color: 5,
            items: list.map((d) => ({ name: d.name, tokens: String(d.tokens ?? '—') })),
          },
        ]
      : [],
  )
  if (!found) return <Note>{say(found === null ? 'Could not be read' : 'Reading')}</Note>
  return (
    <>
      {parts.map((part) => (
        <PartRow key={part.name} part={part} size={0} />
      ))}
      <Note>
        {say('About the size of what {agent} can load, not what is in the context.', {
          agent: name,
        })}
      </Note>
    </>
  )
}

// ---- what the session and its last request took
function Totals({ view }: { view: SessionView }) {
  const t = useTheme()
  const last = view.lastRequest
  const tokens = view.usage?.tokens
  const cost = view.usage?.cost
  if (!tokens && !cost && !last) return null
  const sum = (from: {
    input: number | null
    cacheRead: number | null
    cacheWrite: number | null
  }) => (from.input ?? 0) + (from.cacheRead ?? 0) + (from.cacheWrite ?? 0)
  const block = (
    name: string,
    total: string,
    from?: { input: number; output: number | null; hit: number | null },
  ) => (
    <View>
      <View style={styles.between}>
        <T style={[styles.block, { fontWeight: '500', color: t.ink }]}>{name}</T>
        <T style={[styles.block, styles.number, { color: t.ink2 }]}>{total}</T>
      </View>
      {from && (
        <View style={styles.three}>
          {[
            [say('Input'), brief(from.input)],
            [say('Output'), from.output === null ? '…' : brief(from.output)],
            [say('Cache hit'), hit(from.hit)],
          ].map(([what, figure], i) => (
            <T
              key={what}
              lines={1}
              style={[styles.third, { textAlign: i === 2 ? 'right' : 'left', color: t.ink3 }]}
            >
              {what}
              {'  '}
              <T style={{ color: t.ink2 }}>{figure}</T>
            </T>
          ))}
        </View>
      )}
    </View>
  )
  return (
    <Section>
      <View style={styles.totals}>
        {(tokens || cost) &&
          block(
            say('This session'),
            [
              tokens && say('{n} tokens', { n: brief(tokens.total) }),
              cost && `≈ ${money(cost.amount, cost.currency)}`,
            ]
              .filter(Boolean)
              .join(' · '),
            tokens
              ? { input: sum(tokens), output: tokens.output, hit: cacheHitShare(tokens) }
              : undefined,
          )}
        {last &&
          block(
            say('Last request'),
            last.output === null
              ? say('Under way')
              : say('{n} tokens', { n: brief(sum(last) + last.output) }),
            { input: sum(last), output: last.output, hit: cacheHitShare(last) },
          )}
      </View>
    </Section>
  )
}

// ---- the prompt cache, where the agent tells how long it lasts
function Cache({ view, agent, clock }: { view: SessionView; agent?: AgentStatus; clock: number }) {
  const cache = authoritativeExpiry(cacheExpiry(view, agent?.account ?? null))
  return cache && <Kept view={view} cache={cache} clock={clock} />
}
function Kept({ view, cache, clock }: { view: SessionView; cache: KnownExpiry; clock: number }) {
  const t = useTheme()
  const now = useNow(1000)
  const left = cache.expiresAt - clock - now
  const expired = left <= 0
  const read = brief(view.usage?.used ?? 0)
  const turn = turnCacheHitOf(view.turnCache)
  const last = cacheHitOf(view.lastRequest)
  const shown = turn ?? last
  const several = (turn?.requests ?? 1) > 1
  const minutes = Math.round(cache.ttl / 60_000)
  return (
    <Line
      name={say('Prompt cache')}
      value={expired ? say('Expired') : say('{time} left', { time: countdown(left) })}
    >
      <View style={styles.inside}>
        {!expired && (
          <T style={[styles.text, styles.number, { color: t.ink2 }]}>
            {say('{n} tokens cached', { n: read })}
          </T>
        )}
        {shown && (
          <Figures
            rule={!expired}
            rows={[
              [say(several ? 'Hit this turn' : 'Last hit'), hit(shown.share)],
              [say('Hit by the last request'), several && last ? hit(last.share) : null],
              [say('Cache read'), brief(shown.cacheRead)],
              [say('Cache write'), shown.cacheWrite ? brief(shown.cacheWrite) : null],
              [say('Uncached input'), brief(shown.uncachedInput)],
            ]}
          />
        )}
        <T style={[styles.small, { marginTop: 8, color: t.ink3 }]}>
          {expired
            ? say('The next message reads about {n} tokens again at full price.', { n: read })
            : say('Reply before it runs out and the cached part costs about a tenth as much.')}
        </T>
        <View style={styles.foot}>
          <T style={[styles.small, { color: t.ink3 }]}>
            {say('Last reply {time}', { time: when(cache.lastRequestAt - clock) })}
          </T>
          <T style={[styles.small, { color: t.ink3 }]}>
            {minutes % 60
              ? say('Lasts {n} min', { n: minutes })
              : say('Lasts {n|hour|hours}', { n: minutes / 60 })}
          </T>
        </View>
      </View>
    </Line>
  )
}

// ---- how fast the model writes
function Speed({ speed }: { speed: OutputSpeed }) {
  const t = useTheme()
  const { last, recent, turn, session, firstToken } = speed
  const shown = displaySpeed(speed)
  const whole = shown.scope === 'turn'
  const top =
    Math.max(1, whole ? shown.rate : 0, ...recent.map((r) => r.rate)) *
    (recent.length < 4 ? 1.8 : 1.12)
  const wait = last.firstTokenMs
  const writing = Math.max(0, last.ms - (wait ?? 0))
  const seconds = (ms: number) => say('{n} s', { n: measure(ms / 1000) })
  const average = whole && recent.length > 1 ? shown.rate / top : null
  return (
    <Line name={say('Output speed')} value={`${measure(shown.rate)} tok/s`}>
      <View style={styles.inside}>
        <T style={[styles.text, { color: t.ink2 }]}>
          {whole
            ? say('This turn: {n|request|requests} · {tokens} tokens', {
                n: turn.requests,
                tokens: brief(turn.tokens),
              })
            : say('Latest request: {tokens} tokens', { tokens: brief(last.tokens) })}
        </T>
        <View style={styles.speeds}>
          {Array.from({ length: 12 }, (_, i) => {
            const at = recent[i]
            return (
              <View
                key={i}
                style={[
                  styles.speed,
                  at && {
                    height: `${(at.rate / top) * 100}%`,
                    backgroundColor: t.parts[0],
                    opacity: i === recent.length - 1 ? 1 : 0.28,
                  },
                ]}
              />
            )
          })}
          {average !== null && (
            <View style={[styles.average, { bottom: average * 56 }]}>
              <Dashes color={t.ink3} />
            </View>
          )}
        </View>
        <View style={styles.foot}>
          <T style={[styles.small, { color: t.ink3 }]}>
            {recent.length === 1
              ? say('Last request')
              : say('Last {n} requests', { n: recent.length })}
          </T>
          {average !== null && (
            <View style={styles.key}>
              <View style={{ width: 14, height: 1, overflow: 'hidden' }}>
                <Dashes color={t.ink3} />
              </View>
              <T style={[styles.small, { color: t.ink3 }]}>{say('Turn average')}</T>
            </View>
          )}
        </View>
        <View style={[styles.between, { marginTop: 14 }]}>
          <T style={[styles.text, { fontWeight: '500', color: t.ink }]}>{say('Latest request')}</T>
          <T style={[styles.text, styles.number, { color: t.ink2 }]}>
            {say('{n} tokens', { n: brief(last.tokens) })} · {seconds(last.ms)}
          </T>
        </View>
        <View style={styles.split}>
          {wait !== null && <View style={{ flex: wait, backgroundColor: t.parts[3] }} />}
          <View style={{ flex: writing, backgroundColor: t.parts[0] }} />
        </View>
        {wait !== null && (
          <View style={styles.foot}>
            {(
              [
                [say('First token'), wait, t.parts[3]],
                [say('Writing'), writing, t.parts[0]],
              ] as const
            ).map(([name, ms, color]) => (
              <View key={name} style={styles.key}>
                <View style={[styles.round, { backgroundColor: color }]} />
                <T style={[styles.small, { color: t.ink3 }]}>
                  {name} <T style={{ fontWeight: '500', color: t.ink2 }}>{seconds(ms)}</T>
                </T>
              </View>
            ))}
          </View>
        )}
        <Figures
          rule
          rows={[
            [
              say('Session average'),
              session.requests > (whole ? turn.requests : 1)
                ? `${measure(tokensPerSecond(session.tokens, session.ms))} tok/s · ${say('{n|request|requests}', { n: session.requests })}`
                : null,
            ],
            [
              say('Average first token'),
              firstToken
                ? `${seconds(firstToken.ms / firstToken.requests)} · ${say('{n|request|requests}', { n: firstToken.requests })}`
                : null,
            ],
          ]}
        />
      </View>
    </Line>
  )
}
/** A dashed rule; the three systems draw a dashed border each in their own way, or not at all. */
const Dashes = ({ color }: { color: string }) => (
  <Svg width="100%" height={1}>
    <Path d="M0 0.5H2000" stroke={color} strokeWidth={1} strokeDasharray={[4, 3]} />
  </Svg>
)

// ---- the MCP servers the agent was given
function Servers({ hostId, view }: { hostId: string; view: SessionView }) {
  const t = useTheme()
  const [servers, setServers] = useState<SessionMcpServer[]>([])
  const [busy, setBusy] = useState(false)
  const sessionId = view.id
  const changed = view.mcpChanged ?? []
  const running = isRunning(view)
  const read = useCallback(
    () =>
      request<SessionMcpServer[]>(hostId, 'sessions.mcpServers', { sessionId }).then(
        (list) => setServers(list ?? []),
        () => undefined,
      ),
    [hostId, sessionId],
  )
  useEffect(() => void read(), [read, running, changed.length])
  if (!servers.length && !changed.length) return null
  const act = (method: string, params: object) =>
    void request(hostId, method, params)
      .catch(failed(say('That did not work')))
      .finally(read)
  const needs = servers.filter((s) => !s.off).map((s) => s.state.state)
  return (
    <Line
      name={say('MCP servers')}
      count={servers.length}
      dot={
        needs.includes('error')
          ? t.bad
          : needs.includes('needs-sign-in') || changed.length
            ? t.warn
            : undefined
      }
    >
      <View style={{ paddingBottom: 6 }}>
        {servers.map((server) => (
          <Server
            key={server.serverId}
            server={server}
            act={(action) =>
              act('sessions.mcpServer', { sessionId, serverId: server.serverId, action })
            }
            signIn={() =>
              void request<{ openedOnHost?: boolean }>(hostId, 'market.connect', {
                serverId: server.serverId,
                openOnHost: true,
              }).then(
                () => toast(say('Finish signing in on the computer')),
                failed(say('That did not work')),
              )
            }
          />
        ))}
        {changed.length > 0 && (
          <View style={styles.changed}>
            <T style={[styles.small, { flex: 1, color: t.ink2 }]}>
              {say('Added or changed since this session started: {names}', {
                names: changed.join(', '),
              })}
            </T>
            <Press
              disabled={busy || running}
              onPress={() => {
                setBusy(true)
                request(hostId, 'sessions.applyMcp', { sessionId })
                  .catch(failed(say('That did not work')))
                  .finally(() => setBusy(false))
              }}
              style={[styles.go, { backgroundColor: t.blueBg, opacity: running ? 0.5 : 1 }]}
            >
              <T style={{ fontSize: 14, fontWeight: '500', color: t.blue }}>{say('Use now')}</T>
            </Press>
          </View>
        )}
      </View>
    </Line>
  )
}
function Server({
  server,
  act,
  signIn,
}: {
  server: SessionMcpServer
  act: (action: 'reconnect' | 'off' | 'on') => void
  signIn: () => void
}) {
  const t = useTheme()
  const [open, setOpen] = useState(false)
  const { state, off } = server
  const asks = !off && state.state === 'needs-sign-in' && !server.project
  const [words, color, dot] = off
    ? [say('Off for this session'), t.ink3, t.ink3]
    : {
        running: [say('Connected'), t.ink3, t.ok],
        idle: [say('Idle'), t.ink3, t.ink3],
        starting: [say('Starting'), t.ink3, t.blue],
        'needs-sign-in': [say('Needs sign-in'), t.warnInk, t.warn],
        'by-agent': [say('Run by the agent itself'), t.ink3, t.ink3],
        error: [state.state === 'error' ? state.reason : '', t.badInk, t.bad],
      }[state.state]!
  const button = (name: string, onPress: () => void) => (
    <Press
      onPress={onPress}
      style={[styles.go, { backgroundColor: t.blueBg }]}
      accessibilityLabel={`${name}: ${server.name}`}
    >
      <T style={{ fontSize: 14, fontWeight: '500', color: t.blue }}>{name}</T>
    </Press>
  )
  const opens = !off && !asks && server.routed
  return (
    <>
      <RowPress
        disabled={!opens}
        accessibilityState={opens ? { expanded: open } : undefined}
        onPress={() => {
          tick()
          setOpen(!open)
        }}
        style={styles.server}
      >
        <View style={[styles.tile, { backgroundColor: t.sub, opacity: off ? 0.46 : 1 }]}>
          <Icon
            name={
              /github/i.test(server.name) ? 'github' : server.site ? 'globe' : 'server-stack-01'
            }
            size={17}
            color={t.ink}
          />
        </View>
        <View style={{ flex: 1, opacity: off ? 0.6 : 1 }}>
          <View style={[styles.names, { flex: 0 }]}>
            <T
              lines={1}
              style={{
                flexShrink: 1,
                fontSize: 15,
                lineHeight: 20,
                fontWeight: '500',
                color: t.ink,
              }}
            >
              {server.name}
            </T>
            {server.project && (
              <T style={[styles.tag, { backgroundColor: t.sub, color: t.ink2 }]}>
                {say('This project’s')}
              </T>
            )}
          </View>
          <View style={styles.key}>
            <View style={[styles.dot, { backgroundColor: dot }]} />
            <T lines={1} style={[styles.small, { flexShrink: 1, color }]}>
              {[words, !off && server.tools !== null && say('{n|tool|tools}', { n: server.tools })]
                .filter(Boolean)
                .join(' · ')}
            </T>
          </View>
        </View>
        {opens && !!server.tokens && (
          <T style={[styles.small, styles.number, { color: t.ink3 }]}>
            {say('~{n} a turn', { n: brief(server.tokens) })}
          </T>
        )}
        {off ? (
          button(say('Turn on'), () => act('on'))
        ) : asks ? (
          button(say('Sign in'), signIn)
        ) : opens ? (
          <Chevron open={open} />
        ) : null}
      </RowPress>
      <Fold open={open && opens}>
        <View style={styles.acts}>
          {(
            [
              ['Reconnect', 'reconnect'],
              ['Turn off for this session', 'off'],
            ] as const
          ).map(([name, action]) => (
            <Press
              key={action}
              onPress={() => {
                setOpen(false)
                act(action)
              }}
              style={[styles.act, { backgroundColor: t.sub }]}
            >
              <T style={{ fontSize: 13.5, color: t.ink }}>{say(name)}</T>
            </Press>
          ))}
        </View>
      </Fold>
    </>
  )
}

// ---- the plan's allowances
function Limits({
  limits,
  holding,
  plan,
}: {
  limits: PlanLimit[]
  holding: PlanLimit[]
  plan: string
}) {
  const t = useTheme()
  const left = usePrefs((s) => s.left)
  return (
    <Section>
      <View style={styles.limits}>
        <View style={styles.plan}>
          <T style={[styles.name, { flex: 0, color: t.ink }]}>{say('Plan limits')}</T>
          <View style={[styles.views, { backgroundColor: t.sub }]}>
            {[true, false].map((side) => (
              <Press
                key={String(side)}
                dip={1}
                hitSlop={{ top: 7, bottom: 7 }}
                accessibilityState={{ selected: left === side }}
                onPress={() => {
                  tick()
                  setPrefs({ left: side })
                }}
                style={[
                  styles.view,
                  left === side && [styles.picked, { backgroundColor: t.thumb }],
                ]}
              >
                <T
                  style={{
                    fontSize: 13,
                    fontWeight: '500',
                    color: left === side ? t.ink : t.ink3,
                  }}
                >
                  {say(side ? 'Left' : 'Used')}
                </T>
              </Press>
            ))}
          </View>
          <View style={{ flex: 1 }} />
          {!!plan && (
            <T lines={1} style={[styles.tier, { backgroundColor: t.sub, color: t.ink2 }]}>
              {plan}
            </T>
          )}
        </View>
        {groupsOf(limits, holding).map((group, i) => (
          <View key={i}>
            {group.title && (
              <View style={styles.group}>
                {group.current && <View style={[styles.dot, { backgroundColor: t.on }]} />}
                <T
                  lines={1}
                  style={[
                    styles.small,
                    { flex: 1, fontWeight: '500', color: group.current ? t.ink : t.ink3 },
                  ]}
                >
                  {group.title}
                </T>
                {group.current && (
                  <T style={[styles.current, { backgroundColor: t.blueBg, color: t.blue }]}>
                    {say('In use')}
                  </T>
                )}
              </View>
            )}
            <View style={[styles.cards, !group.title && { marginTop: 8 }]}>
              {group.limits.map(({ limit, name }, at) => (
                <Limit
                  key={limit.window}
                  limit={limit}
                  name={name}
                  left={left}
                  wide={at === group.limits.length - 1 && at % 2 === 0}
                />
              ))}
            </View>
          </View>
        ))}
      </View>
    </Section>
  )
}
function Limit({
  limit,
  name,
  left,
  wide,
}: {
  limit: PlanLimit
  name: string
  left: boolean
  wide: boolean
}) {
  const t = useTheme()
  const [size, setSize] = useState({ width: 0, height: 0 })
  const { percent, reached } = usedNow(limit)
  const known = limit.usedPercent !== null
  const level = reached || percent >= 90 ? 3 : percent >= 70 ? 2 : percent >= 50 ? 1 : 0
  const color = [t.parts[0]!, t.water.mid, t.meter.amber, t.meter.red][level]!
  const ink = [null, null, t.warnInk, t.badInk][level]
  const shown = left ? Math.max(0, 100 - percent) : percent
  return (
    <View
      accessible
      accessibilityLabel={`${name}, ${shown}% ${say(left ? 'Left' : 'Used')}`}
      onLayout={(e) => setSize(e.nativeEvent.layout)}
      style={[styles.limit, { flexBasis: wide ? '100%' : '40%', backgroundColor: t.water.ground }]}
    >
      {size.width > 0 && known && (
        <Water {...size} percent={shown} color={color} deep={level === 3 ? 0.27 : undefined} />
      )}
      <View style={[styles.ring, { borderColor: color, opacity: t.water.ring }]} />
      <View style={styles.between}>
        <T lines={1} style={{ flexShrink: 1, fontSize: 14, fontWeight: '500', color: t.ink }}>
          {name}
        </T>
        <T style={[styles.number, { fontSize: 16, fontWeight: '600', color: ink ?? t.ink }]}>
          {known ? `${shown}%` : '—'}
        </T>
      </View>
      {limit.resetsAt !== null && limit.resetsAt > Date.now() && (
        <View style={[styles.key, { gap: 4 }]}>
          <Icon name="refresh" size={11} color={ink ?? t.ink2} />
          <T lines={1} style={{ fontSize: 12, lineHeight: 16, color: ink ?? t.ink2 }}>
            {until(limit.resetsAt)}
          </T>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  model: { gap: 5, flexDirection: 'row', alignItems: 'center' },
  modelName: { flexShrink: 1, fontSize: 13, fontWeight: '500' },
  number: { fontVariant: ['tabular-nums'] },
  text: { fontSize: 14, lineHeight: 20 },
  small: { fontSize: 13, lineHeight: 18 },
  between: { gap: 10, flexDirection: 'row', justifyContent: 'space-between' },
  names: { flex: 1, gap: 6, flexDirection: 'row', alignItems: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  section: { borderTopWidth: StyleSheet.hairlineWidth },
  line: { height: 46, gap: 6, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center' },
  name: { flex: 1, fontSize: 15.5, fontWeight: '500' },
  value: { fontSize: 14.5, fontVariant: ['tabular-nums'] },
  note: { paddingVertical: 4, fontSize: 13, lineHeight: 19 },
  inside: { paddingHorizontal: 22, paddingBottom: 14 },
  foot: { marginTop: 7, gap: 10, flexDirection: 'row', justifyContent: 'space-between' },
  key: { gap: 6, flexDirection: 'row', alignItems: 'center' },
  round: { width: 8, height: 8, borderRadius: 4 },
  figures: { marginTop: 8, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth },
  figure: {
    height: 28,
    gap: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  filled: { paddingHorizontal: 22, paddingBottom: 12 },
  bar: { height: 26, marginVertical: -3, justifyContent: 'center' },
  track: { height: 8, gap: 1, borderRadius: 4, overflow: 'hidden', flexDirection: 'row' },
  sum: { minHeight: 32, gap: 7, flexDirection: 'row', alignItems: 'center' },
  sumText: { fontSize: 14.5, fontVariant: ['tabular-nums'] },
  details: { height: 32, gap: 3, flexDirection: 'row', alignItems: 'center' },
  parts: { marginTop: 6, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth },
  part: { minHeight: 36, gap: 9, flexDirection: 'row', alignItems: 'center' },
  swatch: { width: 9, height: 9, borderRadius: 3, overflow: 'hidden' },
  tokens: { width: 54, textAlign: 'right', fontSize: 15 },
  item: { height: 28, gap: 12, paddingLeft: 18, flexDirection: 'row', alignItems: 'center' },
  compact: {
    height: 42,
    gap: 7,
    marginTop: 8,
    marginBottom: 2,
    borderRadius: 13,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  totals: { gap: 9, paddingHorizontal: 22, paddingTop: 11, paddingBottom: 12 },
  block: { fontSize: 15, lineHeight: 21 },
  three: { marginTop: 2, flexDirection: 'row' },
  third: { flex: 1, fontSize: 13.5, lineHeight: 19, fontVariant: ['tabular-nums'] },
  speeds: { height: 56, gap: 5, marginTop: 12, flexDirection: 'row', alignItems: 'flex-end' },
  speed: { flex: 1, borderRadius: 4 },
  average: { position: 'absolute', left: -2, right: -2, height: 1, overflow: 'hidden' },
  split: {
    height: 8,
    gap: 1,
    marginTop: 8,
    borderRadius: 4,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  server: {
    minHeight: 54,
    gap: 11,
    paddingVertical: 4,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
  },
  tile: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tag: {
    paddingHorizontal: 5,
    borderRadius: 5,
    overflow: 'hidden',
    fontSize: 11.5,
    lineHeight: 17,
  },
  go: { height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center' },
  acts: { gap: 6, paddingTop: 2, paddingLeft: 65, paddingBottom: 10, flexDirection: 'row' },
  act: {
    height: 36,
    paddingHorizontal: 11,
    borderRadius: 11,
    borderCurve: 'continuous',
    justifyContent: 'center',
  },
  changed: {
    gap: 12,
    paddingHorizontal: 22,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  limits: { paddingHorizontal: 22, paddingTop: 10, paddingBottom: 6 },
  plan: { height: 32, gap: 10, flexDirection: 'row', alignItems: 'center' },
  views: { height: 30, padding: 2, borderRadius: 9, flexDirection: 'row' },
  view: { height: 26, paddingHorizontal: 10, borderRadius: 7, justifyContent: 'center' },
  picked: { boxShadow: '0 1px 3px rgba(0,0,0,0.12)' },
  tier: {
    maxWidth: 130,
    paddingHorizontal: 8,
    borderRadius: 7,
    overflow: 'hidden',
    fontSize: 13,
    lineHeight: 23,
    fontWeight: '500',
  },
  group: { gap: 6, marginTop: 8, marginBottom: 6, flexDirection: 'row', alignItems: 'center' },
  current: {
    paddingHorizontal: 8,
    borderRadius: 10,
    overflow: 'hidden',
    fontSize: 11.5,
    lineHeight: 20,
    fontWeight: '600',
  },
  cards: { gap: 7, flexDirection: 'row', flexWrap: 'wrap' },
  limit: {
    flexGrow: 1,
    gap: 1,
    paddingTop: 9,
    paddingBottom: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  ring: {
    ...StyleSheet.absoluteFill,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
})
