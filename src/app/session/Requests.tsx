import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { LegendList } from '@legendapp/list/react-native'
import * as Clipboard from 'expo-clipboard'
import { memo, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  cacheHitShare,
  inputTotal,
  requestsSummaryMetric,
  type ModelRequest,
  type ModelRequestsOverview,
  type RequestActionKind,
  type RequestTurn,
} from '@shared/model-requests'
import { rawText, useRequests } from '@/core/requests'
import { Fold } from '@/design/Fold'
import { GlassSource } from '@/design/Glass'
import { Icon, type IconName } from '@/design/Icon'
import { Dots, Press, RowPress, T, tick } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say } from '@/i18n'
import { brief, money } from '@/i18n/number'
import { clockOf, lasting } from '@/i18n/time'
import type { Pages } from '../nav'
import { useEdges } from '../place'
import { Head, Top } from '../Top'

const icons: Record<RequestActionKind, IconName> = {
  thinking: 'bulb',
  read: 'source-code',
  search: 'search',
  edit: 'edit',
  run: 'terminal',
  web: 'globe',
  agent: 'layers',
  reply: 'message',
  tool: 'wrench-01',
}
/** What a request did in a few words: the first tool it called, or else its reply or thinking. */
function didWhat({ actions, error }: ModelRequest): {
  icon: IconName
  words: string
  more: number
} {
  const calls = actions.filter((a) => a.kind !== 'thinking' && a.kind !== 'reply')
  const main = calls[0] ?? actions.find((a) => a.kind === 'reply') ?? actions[0]
  if (!main) return { icon: error ? 'alert' : 'bulb', words: error ?? '…', more: 0 }
  const words =
    main.kind === 'thinking'
      ? say('Reasoning')
      : main.kind === 'reply'
        ? say('Replied')
        : main.label
  return { icon: icons[main.kind], words, more: calls.reduce((n, a) => n + a.count, 0) - 1 }
}
const figure = (n: number | null) => (n === null ? '…' : brief(n))
const hit = (share: number | null) => (share === null ? '—' : `${Math.round(share * 100)}%`)
const took = ({ sentAt, endedAt }: ModelRequest) =>
  sentAt !== null && endedAt !== null ? `${Math.round((endedAt - sentAt) / 1000)}s` : '…'

type Item =
  | { type: 'turn'; key: string; turn: RequestTurn; live: boolean }
  | { type: 'request'; key: string; request: ModelRequest; first: boolean }

/** Every request a session made to its model, turn by turn. */
export function Requests({ navigation, route }: NativeStackScreenProps<Pages, 'Requests'>) {
  const { hostId, sessionId } = route.params
  const t = useTheme()
  const { top } = useEdges()
  const { bottom } = useSafeAreaInsets()
  const {
    turns,
    overview,
    before,
    failed: wrong,
    running,
    older,
    retry,
  } = useRequests(hostId, sessionId)
  const [busy, setBusy] = useState(false)
  const items = useMemo(
    () =>
      (turns ?? []).flatMap((turn, i): Item[] => [
        { type: 'turn', key: turn.id, turn, live: running && i === turns!.length - 1 },
        ...turn.requests.map((request, at): Item => ({
          type: 'request',
          key: `${turn.id}/${request.id}`,
          request,
          first: at === 0,
        })),
      ]),
    [turns, running],
  )
  const made = turns?.reduce((n, turn) => n + turn.requests.length, 0) ?? 0
  const count = Math.max(overview?.requests ?? 0, made)
  return (
    <View style={{ flex: 1, backgroundColor: t.page }}>
      <GlassSource>
        {items.length > 0 ? (
          <LegendList
            data={items}
            keyExtractor={(item) => item.key}
            getItemType={(item) => item.type}
            estimatedItemSize={40}
            renderItem={({ item }) =>
              item.type === 'turn' ? (
                <Turn turn={item.turn} live={item.live} />
              ) : (
                <Row
                  request={item.request}
                  first={item.first}
                  hostId={hostId}
                  sessionId={sessionId}
                />
              )
            }
            contentContainerStyle={{ paddingTop: top, paddingBottom: bottom + 20 }}
            ListHeaderComponent={
              <>
                {overview && <Sums overview={overview} count={count} />}
                {overview?.system && <System system={overview.system} />}
                {before && (
                  <Press
                    disabled={busy}
                    onPress={() => {
                      setBusy(true)
                      older()
                        .catch(failed(say('That did not work')))
                        .finally(() => setBusy(false))
                    }}
                    style={styles.older}
                  >
                    {busy ? (
                      <Dots />
                    ) : (
                      <T style={{ fontSize: 14, fontWeight: '500', color: t.blue }}>
                        {say('Earlier turns')}
                      </T>
                    )}
                  </Press>
                )}
              </>
            }
          />
        ) : (
          <View style={styles.middle}>
            {wrong ? (
              <>
                <T style={[styles.empty, { color: t.ink2 }]}>{wrong}</T>
                <Press
                  onPress={() => void retry()}
                  style={[styles.again, { backgroundColor: t.blueBg }]}
                >
                  <T style={{ fontSize: 15, fontWeight: '500', color: t.blue }}>
                    {say('Try again')}
                  </T>
                </Press>
              </>
            ) : turns === undefined ? (
              <Dots size={22} />
            ) : (
              <T style={[styles.empty, { color: t.ink3 }]}>
                {turns === null
                  ? say('The requests of this agent cannot be read yet.')
                  : say('Each request to the model shows here once there is one.')}
              </T>
            )}
          </View>
        )}
        <Head ground="page" />
      </GlassSource>
      <Top
        left={[{ icon: 'back', name: 'Back', onPress: () => navigation.goBack() }]}
        title={
          <>
            <T lines={1} style={[styles.title, { color: t.ink }]}>
              {say('Every request')}
            </T>
            {count > 0 && (
              <T style={[styles.under, { color: t.ink2 }]}>
                {say('{n|request|requests}', { n: count })}
                {running && ` · ${say('live')}`}
              </T>
            )}
          </>
        }
      />
    </View>
  )
}

/** What they add up to. */
function Sums({ overview, count }: { overview: ModelRequestsOverview; count: number }) {
  const t = useTheme()
  const { tokens, source, costUsd } = overview
  const last = requestsSummaryMetric({ source, costUsd, tokens })
  const sums: [string, string][] = [
    [say('Requests'), String(count)],
    [say('Input'), tokens ? figure(inputTotal(tokens)) : '—'],
    [say('Cache hit'), hit(tokens && cacheHitShare(tokens))],
    [say('Output'), tokens ? figure(tokens.output) : '—'],
    last.kind === 'cost'
      ? [say('API cost'), last.costUsd === null ? '—' : money(last.costUsd)]
      : [say('Reasoning'), last.tokens === null ? '—' : brief(last.tokens)],
  ]
  return (
    <View style={[styles.card, styles.sums, { backgroundColor: t.card, borderColor: t.line }]}>
      {sums.map(([name, value], i) => (
        <View
          key={name}
          style={[
            styles.sum,
            i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth },
            { borderColor: t.line },
          ]}
        >
          <T lines={1} style={{ fontSize: 11.5, lineHeight: 15, color: t.ink3 }}>
            {name}
          </T>
          <T lines={1} style={[styles.total, { color: t.ink }]}>
            {value}
          </T>
        </View>
      ))}
    </View>
  )
}
/** What every request starts with. */
function System({ system }: { system: NonNullable<ModelRequestsOverview['system']> }) {
  const t = useTheme()
  const [open, setOpen] = useState(false)
  const chars = system.blocks.reduce((n, b) => n + b.chars, 0)
  const tools = system.toolCount
  return (
    <View style={[styles.card, { marginTop: 10, backgroundColor: t.card, borderColor: t.line }]}>
      <RowPress
        accessibilityState={{ expanded: open }}
        onPress={() => {
          tick()
          setOpen(!open)
        }}
        style={styles.system}
      >
        <Icon name="file-01" size={21} color={t.ink} />
        <View style={{ flex: 1 }}>
          <T lines={1} style={{ fontSize: 16, lineHeight: 22, color: t.ink }}>
            {say('System prompt and tools')}
          </T>
          <T lines={1} style={{ fontSize: 13, lineHeight: 18, color: t.ink2 }}>
            {[
              chars > 0 && say('{n} characters', { n: brief(chars) }),
              tools !== null && say('{n|tool|tools}', { n: tools }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </T>
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={17} color={t.ink3} />
      </RowPress>
      <Fold open={open}>
        <View style={{ paddingLeft: 49, paddingRight: 16, paddingBottom: 10 }}>
          {system.groups.map((group) => (
            <View key={`${group.kind}/${group.name}`} style={styles.fact}>
              <T lines={1} style={{ flexShrink: 1, fontSize: 14, color: t.ink2 }}>
                {group.kind === 'builtin'
                  ? say('Built-in tools')
                  : group.kind === 'mcp'
                    ? `MCP · ${group.name}`
                    : group.name}
              </T>
              <T style={{ fontSize: 14, color: t.ink }}>{group.tools.length}</T>
            </View>
          ))}
        </View>
      </Fold>
    </View>
  )
}

const Turn = memo(function Turn({ turn, live }: { turn: RequestTurn; live: boolean }) {
  const t = useTheme()
  const last = turn.requests.at(-1)
  const from = turn.startedAt ?? turn.requests[0]?.sentAt ?? null
  const time = last?.endedAt && from ? lasting(last.endedAt - from) : null
  const head = { fontSize: 11.5, color: t.ink3 }
  return (
    <View style={styles.turn}>
      <View style={styles.between}>
        <T style={{ fontSize: 13.5, fontWeight: '600', color: t.ink }}>
          {turn.index !== null ? say('Turn {n}', { n: turn.index }) : say('Earlier turn')}
        </T>
        <T style={{ fontSize: 12.5, color: t.ink3 }}>
          {live
            ? say('Under way')
            : [say('{n|request|requests}', { n: turn.requests.length }), time]
                .filter(Boolean)
                .join(' · ')}
        </T>
      </View>
      {!!turn.prompt && (
        <T lines={1} style={{ marginTop: 1, fontSize: 13.5, lineHeight: 19, color: t.ink2 }}>
          {say('You: {text}', { text: turn.prompt })}
        </T>
      )}
      <View style={[styles.cells, { height: 24 }]}>
        <View style={styles.time} />
        <T style={[head, { flex: 1 }]}>{say('Request')}</T>
        <T style={[head, styles.cell, styles.first]}>{say('Input')}</T>
        <T style={[head, styles.cell]}>{say('Output')}</T>
        <T style={[head, styles.cell]}>{say('Cache')}</T>
        <T style={[head, styles.cell, styles.last]}>{say('Time')}</T>
      </View>
    </View>
  )
})

const Row = memo(function Row({
  request,
  first,
  hostId,
  sessionId,
}: {
  request: ModelRequest
  first: boolean
  hostId: string
  sessionId: string
}) {
  const t = useTheme()
  const [open, setOpen] = useState(false)
  const { icon, words, more } = didWhat(request)
  const { tokens } = request
  const bad = request.status === 'failed'
  const cell = [styles.cell, { color: t.ink2 }]
  const facts: [string, string | null][] = [
    [say('Cache read'), tokens.cacheRead === null ? null : brief(tokens.cacheRead)],
    [say('Cache write'), tokens.cacheWrite ? brief(tokens.cacheWrite) : null],
    [say('New input'), tokens.input === null ? null : brief(tokens.input)],
    [say('Output'), figure(tokens.output)],
    [say('Reasoning'), tokens.reasoning ? brief(tokens.reasoning) : null],
    [say('Stopped because'), request.stop],
    [say('Model'), request.model],
  ]
  return (
    <View style={open && { backgroundColor: t.sub2 }}>
      {!first && <View style={[styles.rule, { backgroundColor: t.line }]} />}
      <RowPress
        accessibilityState={{ expanded: open }}
        onPress={() => {
          tick()
          setOpen(!open)
        }}
        style={[styles.cells, { height: 40, paddingHorizontal: 20 }]}
      >
        <T style={[styles.time, { color: t.ink3 }]}>
          {request.sentAt === null ? '' : clockOf(request.sentAt)}
        </T>
        <View style={styles.what}>
          <Icon name={icon} size={14} color={bad ? t.badInk : t.ink} />
          <T lines={1} style={{ flexShrink: 1, fontSize: 13, color: bad ? t.badInk : t.ink }}>
            {words}
          </T>
          {more > 0 && <T style={{ fontSize: 12, color: t.ink3 }}>+{more}</T>}
        </View>
        <T style={[cell, styles.first]}>{figure(inputTotal(tokens))}</T>
        <T style={cell}>{figure(tokens.output)}</T>
        <T style={cell}>{hit(cacheHitShare(tokens))}</T>
        <T style={[cell, styles.last, { color: t.ink3 }]}>{took(request)}</T>
      </RowPress>
      <Fold open={open}>
        <View style={{ paddingLeft: 80, paddingRight: 20, paddingBottom: 12 }}>
          {request.error && (
            <T style={{ paddingVertical: 4, fontSize: 13.5, lineHeight: 19, color: t.badInk }}>
              {request.error}
            </T>
          )}
          {facts.map(
            ([name, value]) =>
              value && (
                <View key={name} style={styles.fact}>
                  <T style={{ fontSize: 14, color: t.ink2 }}>{name}</T>
                  <T lines={1} style={[styles.number, { flexShrink: 1, color: t.ink }]}>
                    {value}
                  </T>
                </View>
              ),
          )}
          <Press
            onPress={() =>
              void rawText(hostId, sessionId, request.raw)
                .then(Clipboard.setStringAsync)
                .then(() => toast(say('Copied')), failed(say('That did not work')))
            }
            style={styles.copy}
          >
            <Icon name="copy" size={15} color={t.blue} />
            <T style={{ fontSize: 13.5, color: t.blue }}>{say('Copy JSON')}</T>
          </Press>
        </View>
      </Fold>
    </View>
  )
})

const styles = StyleSheet.create({
  title: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  under: { fontSize: 13, lineHeight: 17, fontVariant: ['tabular-nums'] },
  middle: { flex: 1, gap: 14, padding: 36, alignItems: 'center', justifyContent: 'center' },
  empty: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  again: { height: 42, paddingHorizontal: 20, borderRadius: 21, justifyContent: 'center' },
  card: {
    marginHorizontal: 16,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  sums: { paddingTop: 12, paddingBottom: 11, paddingHorizontal: 6, flexDirection: 'row' },
  sum: { flex: 1, paddingHorizontal: 8 },
  total: { fontSize: 16, lineHeight: 22, fontWeight: '600', letterSpacing: -0.16 },
  system: {
    minHeight: 56,
    gap: 13,
    paddingVertical: 8,
    paddingLeft: 15,
    paddingRight: 13,
    flexDirection: 'row',
    alignItems: 'center',
  },
  older: { height: 44, marginTop: 8, alignItems: 'center', justifyContent: 'center' },
  turn: { paddingTop: 18, paddingHorizontal: 20 },
  between: { gap: 10, flexDirection: 'row', justifyContent: 'space-between' },
  cells: { flexDirection: 'row', alignItems: 'center' },
  rule: { height: StyleSheet.hairlineWidth, marginLeft: 20 },
  time: { width: 60, fontSize: 12, fontVariant: ['tabular-nums'] },
  what: { flex: 1, gap: 6, flexDirection: 'row', alignItems: 'center' },
  cell: { width: 40, fontSize: 13, textAlign: 'right', fontVariant: ['tabular-nums'] },
  first: { width: 50 },
  last: { width: 34 },
  fact: {
    height: 28,
    gap: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  number: { fontSize: 14, fontVariant: ['tabular-nums'] },
  copy: { height: 36, gap: 6, flexDirection: 'row', alignItems: 'center' },
})
