import { ScrollView, StyleSheet, View } from 'react-native'
import { nameOf, useHosts, type Connection } from '@/core/net/hosts'
import { Icon } from '@/design/Icon'
import { RowPress, SystemMark, T } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { navigation } from '../nav'
import { useEdges } from '../place'

const problems = {
  signed_out: 'Not on the same network. Sign in to reach it through the relay.',
  host_offline: 'The computer is offline',
  wrong_account: 'It is signed in to another account',
  unreachable: 'The relay cannot be reached',
} as const
const ends = {
  removed: 'The computer removed this phone',
  update_client: 'This app is too old for it',
  update_host: 'Update Kettu on the computer',
  other_account: 'It is signed in to another account',
} as const
export function connectionWords(c?: Connection): string {
  switch (c?.state) {
    case 'online':
      return c.via === 'relay' ? say('Connected through the relay') : say('Connected directly')
    case 'stopped':
      return say(ends[c.reason as keyof typeof ends] ?? 'Not connected')
    case 'offline':
      return say((c.problem && problems[c.problem]) || 'Not connected, trying again')
    default:
      return say('Connecting')
  }
}

export function Computers() {
  const t = useTheme()
  const { top, bottom } = useEdges()
  const { hosts, connections } = useHosts()
  return (
    <ScrollView contentContainerStyle={{ paddingTop: top, paddingBottom: bottom + 8, gap: 16 }}>
      {hosts.length > 0 && (
        <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
          {hosts.map((host, i) => (
            <View key={host.id} style={styles.row}>
              {i > 0 && <View style={[styles.rule, { backgroundColor: t.line }]} />}
              <SystemMark platform={host.platform} size={22} />
              <View style={{ flex: 1 }}>
                <T lines={1} style={{ fontSize: 16, lineHeight: 22, color: t.ink }}>
                  {nameOf(host)}
                </T>
                <T style={{ fontSize: 13, lineHeight: 18, color: t.ink2 }}>
                  {connectionWords(connections[host.id])}
                </T>
              </View>
            </View>
          ))}
        </View>
      )}
      <RowPress
        onPress={() => navigation.navigate('Pair')}
        style={[styles.card, styles.row, { backgroundColor: t.card, borderColor: t.line }]}
      >
        <Icon name="plus" size={20} color={t.blue} />
        <T style={{ fontSize: 16, color: t.blue }}>{say('Add a computer')}</T>
      </RowPress>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    borderRadius: 22,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    minHeight: 56,
    paddingVertical: 8,
    paddingHorizontal: 16,
    gap: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  rule: { position: 'absolute', left: 50, right: 0, top: 0, height: StyleSheet.hairlineWidth },
})
