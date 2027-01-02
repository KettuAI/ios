import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { agentsOf, standing, useSettings } from '@/core/computer'
import { useLoad } from '@/core/load'
import { useRead } from '@/core/net/ask'
import { nameOf, useHosts, wake, type Host } from '@/core/net/hosts'
import { useHostLists } from '@/core/net/lists'
import { Cap, Card, Row, Small } from '@/design/Group'
import { Icon } from '@/design/Icon'
import { AgentMark, RowPress, SystemMark, T } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { navigation } from '../nav'
import { useEdges } from '../place'
import { showComputers } from '../computer/ComputerDrawer'
import { connectionWords, Gauges, Online, useComputer } from '../computer/parts'
import { showSignIn } from '../computer/SignIn'
import { NoComputer } from './Home'

/** The computer in the bar, which a tap changes for another. */
export function ComputerTitle() {
  const t = useTheme()
  const host = useComputer()
  const connection = useHosts((s) => (host ? s.connections[host.id] : undefined))
  if (!host) return <T style={[styles.title, { color: t.ink }]}>{say('Computers')}</T>
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${nameOf(host)}, ${connectionWords(connection)}`}
      accessibilityHint={say('Switch computer')}
      onPress={showComputers}
      style={({ pressed }) => [{ maxWidth: '100%', alignItems: 'center' }, pressed && styles.dim]}
    >
      <View style={styles.line}>
        <SystemMark platform={host.platform} size={16} />
        <T lines={1} style={[styles.title, { flexShrink: 1, color: t.ink }]}>
          {nameOf(host)}
        </T>
        <Icon name="chevron-down" size={15} color={t.ink3} />
      </View>
      <View style={styles.line}>
        <Online on={connection?.state === 'online'} />
        <T lines={1} style={{ flexShrink: 1, fontSize: 13, lineHeight: 17, color: t.ink2 }}>
          {connectionWords(connection)}
        </T>
      </View>
    </Pressable>
  )
}

/** One computer: how busy it is, its agents with their allowances, and what is set on it. */
export function Computers() {
  const { top, bottom } = useEdges()
  const host = useComputer()
  if (!host) return <NoComputer />
  return (
    <ScrollView contentContainerStyle={{ paddingTop: top, paddingBottom: bottom + 8 }}>
      <Machine key={host.id} host={host} />
    </ScrollView>
  )
}

function Machine({ host }: { host: Host }) {
  const t = useTheme()
  const hostId = host.id
  const connection = useHosts((s) => s.connections[hostId])
  const online = connection?.state === 'online'
  const load = useLoad(hostId)
  const settings = useSettings(hostId)
  const agents = agentsOf(useHostLists(hostId).agents, settings?.agentOrder)
  const memory = useRead(hostId, 'memory.overview', undefined, ['memory.changed']).data
  const remembered =
    memory && memory.global.length + memory.projects.reduce((n, p) => n + p.count, 0)
  return (
    <>
      {online ? (
        <Card>
          <RowPress
            accessibilityLabel={say('Load')}
            onPress={() => navigation.navigate('Load', { hostId })}
            style={{ paddingHorizontal: 16, paddingTop: 15, paddingBottom: 16 }}
          >
            <Gauges load={load} />
          </RowPress>
        </Card>
      ) : (
        <Card>
          <Row
            first
            icon="wifi-off-01"
            name={connectionWords(connection)}
            lines={2}
            note={
              connection?.state === 'stopped'
                ? undefined
                : say('It may be asleep, or Kettu is not running there. It comes back by itself.')
            }
            end={
              connection?.state === 'offline' && (
                <Small name={say('Try again')} onPress={() => wake(hostId)} />
              )
            }
          />
        </Card>
      )}
      {agents.length > 0 && (
        <>
          <Cap>{say('Agents and allowances')}</Cap>
          <Card>
            {agents.map((agent, i) => {
              const { note, value, signIn } = standing(agent)
              return (
                <Row
                  key={agent.id}
                  first={!i}
                  icon={
                    <View style={agent.disabled && styles.dim}>
                      <AgentMark agentId={agent.id} size={21} />
                    </View>
                  }
                  name={agent.name}
                  note={note}
                  value={value}
                  end={
                    signIn && online ? (
                      <Small name={say('Sign in')} onPress={() => showSignIn(hostId, agent.id)} />
                    ) : undefined
                  }
                  onPress={() => navigation.navigate('Agent', { hostId, agentId: agent.id })}
                />
              )
            })}
          </Card>
        </>
      )}
      <Cap>{say('This computer')}</Cap>
      <Card>
        <Row
          first
          icon="memory"
          name={say('Memory')}
          value={remembered === undefined ? undefined : say('{n|entry|entries}', { n: remembered })}
          onPress={() => navigation.navigate('Memory', { hostId })}
        />
        <Row
          icon="shield"
          name={say('Permissions')}
          onPress={() => navigation.navigate('Permissions', { hostId })}
        />
        <Row
          icon="settings"
          name={say('Settings')}
          onPress={() => navigation.navigate('ComputerSettings', { hostId })}
        />
      </Card>
    </>
  )
}

const styles = StyleSheet.create({
  title: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  line: { maxWidth: '100%', gap: 6, flexDirection: 'row', alignItems: 'center' },
  dim: { opacity: 0.45 },
})
