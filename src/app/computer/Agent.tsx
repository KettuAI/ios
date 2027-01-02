import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { AgentStatus, AutoCompactSettings } from '@shared/agent-host'
import { resolveAtLimitRule } from '@shared/at-limit'
import { agentsOf, setSettings, useOnline, useSettings } from '@/core/computer'
import { groupsOf, usedNow } from '@/core/limits'
import { levelOf, needsSignIn, startConfig } from '@/core/models'
import { ask, useRead } from '@/core/net/ask'
import { useHostLists } from '@/core/net/lists'
import { choiceName, chosen, isOpenMode } from '@/core/options'
import { Cap, Card, Foot, Row, Small } from '@/design/Group'
import { Icon } from '@/design/Icon'
import { AgentMark, Dots, T, tick } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say } from '@/i18n'
import { brief } from '@/i18n/number'
import { until } from '@/i18n/time'
import { navigation, type Pages } from '../nav'
import { Nothing, Page } from '../Page'
import { confirm, PickRow, Switch } from '../session/pickers'
import { install } from './Agents'
import { Bar, useLevel } from './parts'
import { showSignIn } from './SignIn'

export const limitModes = {
  wait: { name: 'Continue after the reset', note: 'The session goes on by itself once it can.' },
  swap: {
    name: 'Switch agent',
    note: 'The first one that can takes over, with what was said before.',
  },
  stop: { name: 'Stop', note: 'The session stops and waits for you.' },
} as const

/** One agent: its account and allowances, what its sessions start with, and the program it is. */
export function Agent({ route }: NativeStackScreenProps<Pages, 'Agent'>) {
  const { hostId, agentId } = route.params
  const t = useTheme()
  const online = useOnline(hostId)
  const settings = useSettings(hostId)
  const lists = useHostLists(hostId)
  const agent = lists.agents.find((a) => a.id === agentId)
  const harness = agentId.split('~', 1)[0]!
  const compact = useRead(hostId, 'agents.autoCompact', { agentId }).data
  if (!agent)
    return (
      <Page title={say('Agent')}>
        <Nothing
          state={lists.loaded ? 'empty' : 'reading'}
          words={say('This agent is not on the computer any more.')}
        />
      </Page>
    )
  const on = !agent.disabled
  const there = agent.state !== 'not-installed'
  const known = lists.options[agentId]
  const start = known ? startConfig(known) : []
  const model = chosen(start.find((o) => o.category === 'model'))
  const level = levelOf(start)
  const mode = start.find((o) => o.category === 'mode')
  const startMode = settings?.startModes[agentId]
  const pickMode = mode && settings && ['claude-code', 'codex'].includes(harness)
  const rule =
    settings?.atLimit &&
    resolveAtLimitRule({
      agentId,
      atLimit: settings.atLimit,
      continueAfterLimit: settings.general.continueAfterLimit,
      autoSwitchAccountOnLimit: settings.general.autoSwitchAccountOnLimit,
      agentOrder: agentsOf(lists.agents, settings.agentOrder).map((a) => a.id),
    })
  const turn = (next: boolean) => {
    const off = settings!.disabledAgents.filter((id) => id !== agentId)
    void setSettings(hostId, { disabledAgents: next ? off : [...off, agentId] }).catch(
      failed(say('That did not work')),
    )
  }
  const account = [agent.account?.email, agent.account?.label].filter(Boolean).join(' · ')
  return (
    <Page title="">
      <View style={styles.hero}>
        <View
          style={[
            styles.mark,
            { borderColor: t.line2, backgroundColor: t.card },
            !on && { opacity: 0.45 },
          ]}
        >
          <AgentMark agentId={agentId} size={40} />
        </View>
        <T style={[styles.name, { color: t.ink }]}>{agent.name}</T>
        {!!account && (
          <T style={{ fontSize: 14, lineHeight: 20, textAlign: 'center', color: t.ink2 }}>
            {account}
          </T>
        )}
        {needsSignIn(agent) && there && on && (
          <View style={{ marginTop: 12 }}>
            <Small
              off={!online}
              name={say('Sign in')}
              onPress={() => showSignIn(hostId, agentId)}
            />
          </View>
        )}
      </View>
      {there && on && agent.limits.length > 0 && <Allowances agent={agent} />}
      {there && rule && (
        <Card>
          <Row
            first
            icon="calendar-03"
            lines={2}
            name={say('When an allowance runs out')}
            value={say(limitModes[rule.mode].name)}
            onPress={() => navigation.navigate('AtLimit', { hostId, agentId })}
          />
        </Card>
      )}
      {there && (model || level || pickMode) && (
        <>
          <Cap>{say('New sessions start with')}</Cap>
          <Card>
            {model && <Row first icon="sparkles" name={say('Model')} value={model} />}
            {level && (
              <Row first={!model} icon="bulb" name={say('Reasoning effort')} value={level} />
            )}
            {pickMode && (
              <Row
                first={!model && !level}
                icon="shield"
                name={say('Permissions')}
                value={
                  startMode
                    ? choiceName(
                        mode,
                        mode.choices?.find((c) => c.value === startMode) ?? {
                          value: startMode,
                          name: startMode,
                        },
                      )
                    : say('As {name} has it', { name: agent.harnessName })
                }
                onPress={() =>
                  showSheet((close) => (
                    <>
                      <SheetHead title={say('Permissions of new sessions')} close={close} />
                      <View style={styles.sheet}>
                        {[...(mode.choices ?? []), null].map((choice) => (
                          <PickRow
                            key={choice?.value ?? ''}
                            name={
                              choice
                                ? choiceName(mode, choice)
                                : say('As {name} has it', { name: agent.harnessName })
                            }
                            note={choice?.description}
                            bad={!!choice && isOpenMode(choice.value)}
                            on={(choice?.value ?? undefined) === startMode}
                            onPress={() => {
                              tick()
                              close()
                              void setSettings(hostId, {
                                startModes: { [agentId]: choice?.value ?? null },
                              }).catch(failed(say('That did not work')))
                            }}
                          />
                        ))}
                      </View>
                    </>
                  ))
                }
              />
            )}
          </Card>
          {(model || level) && (
            <Foot>{say('The model and effort are the ones you used last.')}</Foot>
          )}
        </>
      )}
      <Cap>{say('Program')}</Cap>
      <Card>
        <Program hostId={hostId} agent={agent} online={online} />
        {compact && (
          <Row
            name={say('Compacts by itself')}
            note={say('Before the context is full, and then goes on.')}
            value={compactWords(compact)}
          />
        )}
      </Card>
      <Card>
        <Row
          first
          name={say('Turned on')}
          note={say('Turned off, it is not among the agents to choose.')}
          end={
            settings && (
              <Switch on={on} label={say('Turned on')} onChange={(next) => online && turn(next)} />
            )
          }
        />
        {agent.canLogout && agent.signIn === 'signed-in' && on && (
          <Row
            icon="logout-03"
            kind="bad"
            plain
            name={say('Sign out')}
            onPress={() =>
              confirm(
                say('Sign out of {name}?', { name: agent.name }),
                say('Its sessions stay. To go on with them, sign in again.'),
                say('Sign out'),
                () =>
                  void ask(hostId, 'agents.logout', { agentId }).then(
                    () => toast(say('Signed out')),
                    failed(say('That did not work')),
                  ),
              )
            }
          />
        )}
      </Card>
    </Page>
  )
}

const compactWords = ({ all, unit }: AutoCompactSettings) =>
  all === null ? say('Automatic') : unit === 'percent' ? `${all}%` : brief(all)

/** Each window of the plan: how much is used and when it starts anew. */
function Allowances({ agent }: { agent: AgentStatus }) {
  const t = useTheme()
  const level = useLevel()
  const groups = groupsOf(agent.limits, [])
  return (
    <Card style={styles.limits}>
      {groups.map((group, i) => (
        <View key={group.title ?? i} style={{ gap: 11 }}>
          <T style={{ fontSize: 15, lineHeight: 20, fontWeight: '600', color: t.ink }}>
            {group.title ?? say('Allowances')}
          </T>
          {group.limits.map(({ limit, name }) => {
            const { percent } = usedNow(limit)
            const known = limit.usedPercent !== null || limit.state === 'reached'
            const ahead = limit.resetsAt !== null && limit.resetsAt > Date.now()
            return (
              <View key={limit.window} style={{ gap: 6 }}>
                <View style={styles.limit}>
                  <T
                    lines={1}
                    style={{ flexShrink: 1, fontSize: 14, lineHeight: 19, color: t.ink }}
                  >
                    {name}
                  </T>
                  <T lines={1} style={{ flex: 1, fontSize: 13, lineHeight: 19, color: t.ink3 }}>
                    {ahead && say('resets {when}', { when: until(limit.resetsAt!) })}
                  </T>
                  <T style={[styles.figure, { color: t.ink }]}>{known ? `${percent}%` : '—'}</T>
                </View>
                <Bar percent={percent} color={level(percent)} />
              </View>
            )
          })}
        </View>
      ))}
    </Card>
  )
}

/** The version that runs, and a newer one to take. */
function Program({
  hostId,
  agent,
  online,
}: {
  hostId: string
  agent: AgentStatus
  online: boolean
}) {
  const t = useTheme()
  const [asked, setAsked] = useState(false)
  const { task, update } = agent
  const version = agent.version ?? agent.package?.version ?? agent.release?.version
  const newer = update?.cliVersion ?? update?.adapterVersion
  const working = task?.state === 'running' || asked
  const there = agent.state !== 'not-installed'
  return (
    <Row
      first
      icon="download"
      name={there ? (version ?? agent.harnessName) : say('Not installed')}
      note={
        task?.state === 'running' ? (
          (task.progress.at(-1) ?? say(task.kind === 'install' ? 'Installing' : 'Updating'))
        ) : task?.state === 'failed' ? (
          <T style={{ fontSize: 13, lineHeight: 18, color: t.badInk }}>
            {task.error ?? say('That did not work')}
          </T>
        ) : newer && there ? (
          say('{version} is out', { version: newer })
        ) : undefined
      }
      end={
        working ? (
          <Dots />
        ) : !there ? (
          <Small off={!online} name={say('Install')} onPress={() => install(hostId, agent)} />
        ) : newer ? (
          <Small
            off={!online}
            name={say('Update')}
            onPress={() => {
              setAsked(true)
              void ask(hostId, 'agents.update', { agentId: agent.id })
                .catch(failed(say('It was not updated')))
                .finally(() => setAsked(false))
            }}
          />
        ) : (
          <Icon name="check" size={17} color={t.ok} />
        )
      }
    />
  )
}

const styles = StyleSheet.create({
  hero: { marginTop: -18, paddingBottom: 20, paddingHorizontal: 32, alignItems: 'center' },
  mark: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    marginTop: 12,
    marginBottom: 2,
    fontSize: 22,
    lineHeight: 29,
    fontWeight: '600',
    textAlign: 'center',
  },
  limits: { gap: 16, paddingHorizontal: 16, paddingTop: 13, paddingBottom: 16 },
  limit: { gap: 8, flexDirection: 'row', alignItems: 'baseline' },
  figure: { fontSize: 14, lineHeight: 19, fontWeight: '600', fontVariant: ['tabular-nums'] },
  sheet: { paddingBottom: 8 },
})
