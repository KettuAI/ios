import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { View } from 'react-native'
import {
  AT_LIMIT_MODES,
  defaultAtLimitSteps,
  resolveAtLimitRule,
  type AtLimitMode,
  type AtLimitStep,
} from '@shared/at-limit'
import { agentsOf, setSettings, useOnline, useSettings } from '@/core/computer'
import { tightest } from '@/core/limits'
import { needsSignIn } from '@/core/models'
import { useHostLists } from '@/core/net/lists'
import { Cap, Card, Foot, Row } from '@/design/Group'
import { Icon } from '@/design/Icon'
import { AgentMark, Press, tick } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { useTheme } from '@/design/theme'
import { failed } from '@/design/Toast'
import { t as say } from '@/i18n'
import type { Pages } from '../nav'
import { Nothing, Page } from '../Page'
import { PickRow } from '../session/pickers'
import { limitModes } from './Agent'

/** What an agent's sessions do once its allowance is used up. */
export function AtLimit({ route }: NativeStackScreenProps<Pages, 'AtLimit'>) {
  const { hostId, agentId } = route.params
  const t = useTheme()
  const online = useOnline(hostId)
  const settings = useSettings(hostId)
  const lists = useHostLists(hostId)
  const agents = agentsOf(lists.agents, settings?.agentOrder)
  const name = agents.find((a) => a.id === agentId)?.name ?? ''
  if (!settings)
    return (
      <Page title={say('When an allowance runs out')} sub={name}>
        <Nothing state="reading" />
      </Page>
    )
  const rule = resolveAtLimitRule({
    agentId,
    atLimit: settings.atLimit,
    continueAfterLimit: settings.general.continueAfterLimit,
    autoSwitchAccountOnLimit: settings.general.autoSwitchAccountOnLimit,
    agentOrder: agents.map((a) => a.id),
  })
  const kept = settings.atLimit?.[agentId]?.to ?? rule.to
  const keep = (mode: AtLimitMode, to: AtLimitStep[]) => {
    if (!online) return
    tick()
    void setSettings(hostId, { atLimit: { [agentId]: { mode, to } } }).catch(
      failed(say('That did not work')),
    )
  }
  const others = agents.filter(
    (a) => a.id !== agentId && !a.disabled && !rule.to.some((s) => s.agent === a.id),
  )
  return (
    <Page title={say('When an allowance runs out')} sub={name}>
      <Card>
        {AT_LIMIT_MODES.map((mode, i) => (
          <Row
            key={mode}
            first={!i}
            name={say(limitModes[mode].name)}
            note={say(limitModes[mode].note)}
            end={rule.mode === mode && <Icon name="check" size={21} color={t.blue} />}
            onPress={() =>
              keep(
                mode,
                mode === 'swap' && !kept.length
                  ? defaultAtLimitSteps({ agentId, candidates: agents.filter((a) => !a.disabled) })
                  : kept,
              )
            }
          />
        ))}
      </Card>
      {rule.mode === 'swap' && (
        <>
          <Cap>{say('Who takes over, from the top down')}</Cap>
          <Card>
            {rule.to.map((step, i) => {
              const agent = agents.find((a) => a.id === step.agent)
              const used = agent && tightest(agent.limits)
              const without = (at: number) => rule.to.filter((_, n) => n !== at)
              return (
                <Row
                  key={step.agent}
                  first={!i}
                  icon={<AgentMark agentId={step.agent} size={21} />}
                  name={agent?.name ?? step.agent}
                  note={
                    !agent
                      ? say('Not on the computer any more')
                      : needsSignIn(agent)
                        ? say('Not signed in')
                        : agent.disabled
                          ? say('Turned off')
                          : step.model
                  }
                  value={used && say('{n}% left', { n: Math.max(0, 100 - used.percent) })}
                  end={
                    <View style={{ flexDirection: 'row' }}>
                      {i > 0 && (
                        <Press
                          hitSlop={6}
                          accessibilityLabel={say('Earlier')}
                          onPress={() => {
                            const to = without(i)
                            to.splice(i - 1, 0, step)
                            keep('swap', to)
                          }}
                          style={{ padding: 6 }}
                        >
                          <Icon name="chevron-up" size={18} color={t.ink2} />
                        </Press>
                      )}
                      <Press
                        hitSlop={6}
                        accessibilityLabel={say('Remove')}
                        onPress={() => keep('swap', without(i))}
                        style={{ padding: 6 }}
                      >
                        <Icon name="close" size={18} color={t.ink2} />
                      </Press>
                    </View>
                  }
                />
              )
            })}
            {others.length > 0 && (
              <Row
                first={!rule.to.length}
                icon="plus"
                kind="blue"
                plain
                name={say('Add')}
                onPress={() =>
                  showSheet((close) => (
                    <>
                      <SheetHead title={say('Who takes over')} close={close} />
                      <View style={{ paddingBottom: 8 }}>
                        {others.map((a) => (
                          <PickRow
                            key={a.id}
                            icon={<AgentMark agentId={a.id} size={21} />}
                            name={a.name}
                            onPress={() => {
                              keep('swap', [...rule.to, { agent: a.id }])
                              close()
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
        </>
      )}
      <Foot>{say('For {name} only. Each agent has its own.', { name })}</Foot>
    </Page>
  )
}
