import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { View } from 'react-native'
import type { AgentStatus } from '@shared/agent-host'
import { agentsOf, offeredOf, standing, useOnline, useSettings } from '@/core/computer'
import { ask } from '@/core/net/ask'
import { useHostLists } from '@/core/net/lists'
import { Cap, Card, Foot, Row, Small } from '@/design/Group'
import { AgentMark, Dots, tick } from '@/design/parts'
import { failed } from '@/design/Toast'
import { t as say } from '@/i18n'
import { navigation, type Pages } from '../nav'
import { Nothing, Page } from '../Page'
import { OfComputer } from './parts'

/** The agents of a computer, and those it could have. */
export function Agents({ route }: NativeStackScreenProps<Pages, 'Agents'>) {
  const { hostId } = route.params
  const online = useOnline(hostId)
  const settings = useSettings(hostId)
  const lists = useHostLists(hostId)
  const own = agentsOf(lists.agents, settings?.agentOrder)
  const offered = offeredOf(lists.agents)
  return (
    <Page title={say('Agents')} sub={<OfComputer hostId={hostId} />}>
      {!own.length && !offered.length && <Nothing state="reading" />}
      {own.length > 0 && (
        <Card>
          {own.map((agent, i) => {
            const { note, value } = standing(agent)
            const plan = agent.account?.label
            return (
              <Row
                key={agent.id}
                first={!i}
                icon={
                  <View style={agent.disabled && { opacity: 0.45 }}>
                    <AgentMark agentId={agent.id} size={21} />
                  </View>
                }
                name={agent.name}
                note={
                  [
                    value?.endsWith('%') ? plan : note,
                    settings?.general.defaultAgent === agent.id && say('default'),
                  ]
                    .filter(Boolean)
                    .join(' · ') || undefined
                }
                value={value}
                onPress={() => navigation.navigate('Agent', { hostId, agentId: agent.id })}
              />
            )
          })}
        </Card>
      )}
      {offered.length > 0 && (
        <>
          <Cap>{say('Can be added')}</Cap>
          <Card>
            {offered.map((agent, i) => (
              <Offer
                key={agent.id}
                agent={agent}
                first={!i}
                add={online ? () => install(hostId, agent) : undefined}
              />
            ))}
          </Card>
          <Foot>{say('It is installed on the computer, and this phone only asks for it.')}</Foot>
        </>
      )}
    </Page>
  )
}

export function install(hostId: string, { id }: AgentStatus) {
  tick()
  void ask(hostId, 'agents.install', { agentId: id }).catch(failed(say('It was not installed')))
}
function Offer({ agent, first, add }: { agent: AgentStatus; first: boolean; add?: () => void }) {
  const { task } = agent
  return (
    <Row
      first={first}
      icon={<AgentMark agentId={agent.id} size={21} />}
      name={agent.harnessName}
      note={
        task?.state === 'failed'
          ? (task.error ?? say('It was not installed'))
          : task
            ? (task.progress.at(-1) ?? say('Installing'))
            : undefined
      }
      end={
        task?.state === 'running' ? (
          <Dots />
        ) : (
          <Small
            off={!add}
            name={task ? say('Try again') : say('Install')}
            onPress={() => add?.()}
          />
        )
      }
    />
  )
}
