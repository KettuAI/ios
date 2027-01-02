import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { StyleSheet, View } from 'react-native'
import Svg, { Line, Polyline } from 'react-native-svg'
import type { HostLoad } from '@shared/host-load'
import { loadOf, useLoads } from '@/core/load'
import { Card, Foot, Row } from '@/design/Group'
import { T } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { bytes } from '@/i18n/number'
import type { Pages } from '../nav'
import { Nothing, Page } from '../Page'
import { OfComputer } from './parts'

const WIDE = 340
const HIGH = 124
const MINUTE = 60_000
const MEMORY = '#8b5cf6'

/** How busy a computer is, live while this page is open. */
export function Load({ route }: NativeStackScreenProps<Pages, 'Load'>) {
  const { hostId } = route.params
  const loads = useLoads(hostId)
  const now = loads.at(-1)
  return (
    <Page title={say('Load')} sub={<OfComputer hostId={hostId} />}>
      {now ? (
        <>
          <Chart loads={loads} />
          <Card>
            <Row
              first
              icon="cpu"
              name={say('CPU')}
              value={`${say('{n|core|cores}', { n: now.cpu.cores })} · ${loadOf(now).cpu}%`}
            />
            <Row
              icon="memory"
              name={say('Memory used')}
              value={`${bytes(now.memory.used, 1024).replace(/ .*/, '')} / ${bytes(now.memory.total, 1024)}`}
            />
            {now.disk && (
              <Row
                icon="hard-drive"
                name={say('Disk')}
                value={say('{size} free', { size: bytes(now.disk.free) })}
              />
            )}
            {now.battery && (
              <Row icon="battery-charging-01" name={say('Battery')} value={battery(now.battery)} />
            )}
          </Card>
          {(now.network || now.io) && (
            <Card>
              {now.network && (
                <Row
                  first
                  icon="globe"
                  name={say('Network')}
                  value={`↓ ${rate(now.network.receivePerSecond)}   ↑ ${rate(now.network.sendPerSecond)}`}
                />
              )}
              {now.io && (
                <Row
                  first={!now.network}
                  icon="hard-drive"
                  name={say('Disk activity')}
                  value={`${say('Reads')} ${rate(now.io.readPerSecond)}   ${say('Writes')} ${rate(now.io.writePerSecond)}`}
                />
              )}
            </Card>
          )}
          <Foot>{say('Read only while you look at this page.')}</Foot>
        </>
      ) : (
        <Nothing state="reading" />
      )}
    </Page>
  )
}

const rate = (n: number) => `${bytes(n)}/s`
function battery({ percent, charging, onBattery }: NonNullable<HostLoad['battery']>): string {
  const state = charging ? say('charging') : onBattery ? say('on battery') : say('plugged in')
  return percent === undefined ? state : `${Math.round(percent)}% · ${state}`
}

function Chart({ loads }: { loads: HostLoad[] }) {
  const t = useTheme()
  const last = loads.at(-1)!
  const now = loadOf(last)
  const line = (of: (load: HostLoad) => number) =>
    loads
      .map((l) => `${(1 - (last.at - l.at) / MINUTE) * WIDE},${HIGH - 4 - (of(l) / 100) * 110}`)
      .join(' ')
  const key = (color: string, name: string, percent: number) => (
    <View style={styles.key}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <T style={{ fontSize: 14, lineHeight: 19, color: t.ink2 }}>{name}</T>
      <T style={[styles.figure, { color: t.ink }]}>{percent}%</T>
    </View>
  )
  return (
    <Card style={styles.chart}>
      <View style={{ gap: 18, flexDirection: 'row' }}>
        {key(t.on, say('CPU'), now.cpu)}
        {key(MEMORY, say('Memory used'), now.memory)}
      </View>
      <Svg
        width="100%"
        viewBox={`0 0 ${WIDE} ${HIGH}`}
        style={{ aspectRatio: WIDE / HIGH, marginTop: 10, marginBottom: 6 }}
      >
        {[10, 65, 120].map((y) => (
          <Line key={y} x1={0} x2={WIDE} y1={y} y2={y} stroke={t.line} strokeWidth={1} />
        ))}
        {(
          [
            [MEMORY, (l) => loadOf(l).memory],
            [t.on, (l) => l.cpu.percent],
          ] as [string, (l: HostLoad) => number][]
        ).map(([color, of]) => (
          <Polyline
            key={color}
            points={line(of)}
            fill="none"
            stroke={color}
            strokeWidth={2.2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
      </Svg>
      <T style={{ fontSize: 12.5, lineHeight: 17, color: t.ink3 }}>{say('The last minute')}</T>
    </Card>
  )
}

const styles = StyleSheet.create({
  chart: { paddingTop: 15, paddingBottom: 13, paddingHorizontal: 16 },
  key: { gap: 7, flexDirection: 'row', alignItems: 'center' },
  swatch: { width: 9, height: 9, borderRadius: 3 },
  figure: { fontSize: 14, lineHeight: 19, fontWeight: '600', fontVariant: ['tabular-nums'] },
})
