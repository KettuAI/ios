import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import type { BotRequest } from '@shared/bots'
import { isOngoing, notDone, onHand, steps, stepsOf, workState } from '@/core/bots'
import { ask, useRead } from '@/core/net/ask'
import { useHostLists } from '@/core/net/lists'
import { Cap, Card, Row, Small } from '@/design/Group'
import { Dots, Press, RowPress, T, tick } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say, type Text } from '@/i18n'
import { when } from '@/i18n/time'
import { openSession, type Pages } from '../nav'
import { Nothing } from '../Page'
import { showMenu } from '../session/pickers'
import { BotPage } from './parts'

const WEEK = 7 * 86_400_000
type Kind = 'all' | 'waits' | 'not'
const kinds: [Kind, Text][] = [
  ['all', 'All'],
  ['waits', 'Waits for you'],
  ['not', 'Not done'],
]
/** What a Bot does, has in its line and did, each with how far it got. */
export function BotWork({ route }: NativeStackScreenProps<Pages, 'BotWork'>) {
  const t = useTheme()
  const { hostId, botId } = route.params
  const lists = useHostLists(hostId)
  const [kind, setKind] = useState<Kind>('all')
  // The list holds what is new; what is older comes with a page of its own.
  const { data } = useRead(hostId, 'bots.requests', { botId, limit: 50 }, ['bot.request'])
  const known = lists.work.filter((w) => w.botId === botId)
  const all = [
    ...known,
    ...(data?.requests ?? []).filter((w) => !known.some((k) => k.id === w.id)),
  ].filter((w) => !w.supersededBy)
  const is: Record<Kind, (w: BotRequest) => boolean> = {
    all: () => true,
    waits: (w) => w.status === 'waiting_user',
    not: notDone,
  }
  const shown = all.filter(is[kind])
  const queued = (w: BotRequest) => ['received', 'queued', 'waiting_host'].includes(w.status)
  const hands = onHand({ ...lists, work: shown }, botId)
  const ended = shown
    .filter((w) => !isOngoing(w))
    .sort((a, b) => (b.endedAt ?? b.updatedAt) - (a.endedAt ?? a.updatedAt))
  const since = Date.now() - WEEK
  const groups: [Text, BotRequest[]][] = [
    ['At work', hands.filter((w) => !queued(w))],
    ['In line', hands.filter(queued)],
    ['Last 7 days', ended.filter((w) => (w.endedAt ?? w.updatedAt) >= since)],
    ['Before that', ended.filter((w) => (w.endedAt ?? w.updatedAt) < since)],
  ]
  return (
    <BotPage {...{ hostId, botId }} title={say('What it worked on')}>
      {() => (
        <>
          <ScrollView
            horizontal
            style={{ flexGrow: 0 }}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.pills}
          >
            {kinds.map(([key, name]) => {
              const on = key === kind
              return (
                <Press
                  key={key}
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    tick()
                    setKind(key)
                  }}
                  style={[
                    styles.pill,
                    { backgroundColor: on ? t.blueBg : t.card, borderColor: t.line },
                  ]}
                >
                  <T style={[styles.pillText, { color: on ? t.blue : t.ink }]}>{say(name)}</T>
                  <T style={[styles.pillText, { color: on ? t.blue : t.ink3 }]}>
                    {all.filter(is[key]).length}
                  </T>
                </Press>
              )
            })}
          </ScrollView>
          {groups.map(
            ([name, works]) =>
              works.length > 0 && (
                <View key={name}>
                  <Cap>{say(name)}</Cap>
                  <Card>
                    {works.map((work, i) =>
                      queued(work) ? (
                        <Row
                          key={work.id}
                          first={!i}
                          icon="clock-01"
                          name={work.title}
                          note={[work.projectName, workState(work)].filter(Boolean).join(' · ')}
                          end={
                            i > 0 && work.status === 'queued' ? (
                              <Small
                                main={false}
                                name={say('Do it first')}
                                onPress={() =>
                                  void ask(hostId, 'bots.moveToFront', {
                                    requestId: work.id,
                                  }).catch(failed(say('That did not work')))
                                }
                              />
                            ) : undefined
                          }
                        />
                      ) : (
                        <Work key={work.id} first={!i} {...{ hostId, work }} />
                      ),
                    )}
                  </Card>
                </View>
              ),
          )}
          {!shown.length && (
            <Nothing
              state="empty"
              words={
                kind === 'all'
                  ? say('What you give it to do shows here, with how far it is.')
                  : say('Nothing here yet')
              }
            />
          )}
        </>
      )}
    </BotPage>
  )
}

function Work({ hostId, work, first }: { hostId: string; work: BotRequest; first: boolean }) {
  const t = useTheme()
  const states = stepsOf(work)
  const colors = { done: t.ok, now: t.fox, bad: t.bad, todo: t.sub2 }
  const inks = { done: t.ink2, now: t.foxInk, bad: t.badInk, todo: t.ink3 }
  const why = notDone(work) ? work.error : work.delivery?.summary || work.summary
  const open = () => {
    if (work.sessionId) openSession(work.targetHostId ?? hostId, work.sessionId)
  }
  const more = () =>
    showMenu(work.title, [
      [
        ...(work.sessionId
          ? [{ icon: 'bubble-chat' as const, name: say('Open the session'), onPress: open }]
          : []),
        ...(isOngoing(work)
          ? [
              {
                icon: 'stop-circle' as const,
                name: say('Stop it'),
                bad: true,
                onPress: () =>
                  void ask(hostId, 'bots.cancelRequest', { requestId: work.id }).catch(
                    failed(say('That did not work')),
                  ),
              },
            ]
          : [
              {
                icon: 'archive' as const,
                name: say('Put away'),
                onPress: () =>
                  void ask(hostId, 'bots.archiveRequests', { requestIds: [work.id] }).then(
                    () => toast(say('Put away')),
                    failed(say('That did not work')),
                  ),
              },
            ]),
      ],
    ])
  return (
    <RowPress onPress={open} onLongPress={more} style={styles.work}>
      {!first && <View style={[styles.rule, { backgroundColor: t.line }]} />}
      <View style={{ gap: 10, flexDirection: 'row', alignItems: 'center' }}>
        <T
          lines={1}
          style={{ flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '500', color: t.ink }}
        >
          {work.title}
        </T>
        {work.status === 'running' ? (
          <Dots />
        ) : (
          <T style={{ fontSize: 14, color: work.status === 'waiting_user' ? t.foxInk : t.ink3 }}>
            {isOngoing(work) ? workState(work) : when(work.endedAt ?? work.updatedAt)}
          </T>
        )}
      </View>
      <T lines={2} style={{ fontSize: 13.5, lineHeight: 18, color: t.ink2 }}>
        {[work.workspace ? '' : work.projectName, why].filter(Boolean).join(' · ') ||
          workState(work)}
      </T>
      <View style={styles.steps}>
        {states.map((state, i) => (
          <View key={i} style={{ flex: 1, gap: 4 }}>
            <View style={{ height: 4, borderRadius: 2, backgroundColor: colors[state] }} />
            <T lines={1} style={{ fontSize: 12.5, lineHeight: 17, color: inks[state] }}>
              {say(steps[i]!)}
            </T>
          </View>
        ))}
      </View>
    </RowPress>
  )
}

const styles = StyleSheet.create({
  pills: { gap: 9, paddingHorizontal: 16, paddingBottom: 18 },
  pill: {
    height: 36,
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
  },
  pillText: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  work: { paddingHorizontal: 16, paddingVertical: 12 },
  rule: { position: 'absolute', left: 16, right: 0, top: 0, height: StyleSheet.hairlineWidth },
  steps: { gap: 5, marginTop: 10, flexDirection: 'row' },
})
