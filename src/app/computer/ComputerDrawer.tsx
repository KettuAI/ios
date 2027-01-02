import { StyleSheet, View } from 'react-native'
import { homeOf } from '@/core/home'
import { useLoad } from '@/core/load'
import { nameOf, useHosts, type Host } from '@/core/net/hosts'
import { useLists } from '@/core/net/lists'
import { Icon } from '@/design/Icon'
import { RowPress, SystemMark, T, tick } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { navigation } from '../nav'
import { setComputer } from '../place'
import { connectionWords, Gauges, Online, useComputer } from './parts'

/** Which computer to look at, with how busy each is. */
export const showComputers = () => showSheet((close) => <Computers close={close} />)

function Computers({ close }: { close: () => void }) {
  const t = useTheme()
  const hosts = useHosts((s) => s.hosts)
  const now = useComputer()
  return (
    <>
      <SheetHead title={say('Choose a computer')} close={close} />
      {hosts.map((host) => (
        <One
          key={host.id}
          host={host}
          on={host.id === now?.id}
          onPress={() => {
            tick()
            setComputer(host.id)
            close()
          }}
        />
      ))}
      <RowPress
        onPress={() => {
          close()
          navigation.navigate('Pair')
        }}
        style={styles.row}
      >
        <View style={[styles.mark, { borderColor: t.line2, backgroundColor: t.card }]}>
          <Icon name="plus" size={19} color={t.blue} />
        </View>
        <T style={[styles.name, { color: t.blue }]}>{say('Add a computer')}</T>
      </RowPress>
    </>
  )
}

function One({ host, on, onPress }: { host: Host; on: boolean; onPress: () => void }) {
  const t = useTheme()
  const connection = useHosts((s) => s.connections[host.id])
  const online = connection?.state === 'online'
  const load = useLoad(host.id)
  const running = useLists((all) => homeOf(all, host.id).running.length)
  const asks = useLists((all) => homeOf(all, host.id).asks.length)
  const words = [
    connectionWords(connection),
    online && running > 0 && say('{n} running', { n: running }),
    online && asks > 0 && say('{n} waiting for you', { n: asks }),
  ].filter(Boolean)
  return (
    <RowPress accessibilityState={{ selected: on }} onPress={onPress}>
      <View style={styles.row}>
        <View style={[styles.mark, { borderColor: t.line2, backgroundColor: t.card }]}>
          <SystemMark platform={host.platform} size={18} />
        </View>
        <View style={{ flex: 1 }}>
          <T lines={1} style={[styles.name, { color: t.ink }]}>
            {nameOf(host)}
          </T>
          <View style={styles.state}>
            <Online on={online} />
            <T lines={1} style={{ flex: 1, fontSize: 13, lineHeight: 18, color: t.ink2 }}>
              {words.join(' · ')}
            </T>
          </View>
        </View>
        {on && <Icon name="check" size={21} color={t.blue} />}
      </View>
      {online && (
        <View style={styles.gauges}>
          <Gauges load={load} />
        </View>
      )}
    </RowPress>
  )
}

const styles = StyleSheet.create({
  row: {
    minHeight: 58,
    gap: 12,
    paddingVertical: 7,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
  },
  mark: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 16, lineHeight: 22, fontWeight: '500' },
  state: { gap: 6, flexDirection: 'row', alignItems: 'center' },
  gauges: { paddingLeft: 66, paddingRight: 20, paddingBottom: 10 },
})
