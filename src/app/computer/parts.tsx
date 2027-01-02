import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import type { HostLoad } from '@shared/host-load'
import { loadOf } from '@/core/load'
import { nameOf, useHosts, type Connection, type Host } from '@/core/net/hosts'
import { SystemMark, T } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say, type Text } from '@/i18n'
import { usePlace } from '../place'

/** The computer its tab shows: the one picked there, else one that is connected. */
export function useComputer(): Host | undefined {
  const picked = usePlace((s) => s.computer)
  return useHosts(
    ({ hosts, connections }) =>
      hosts.find((h) => h.id === picked) ??
      hosts.find((h) => connections[h.id]?.state === 'online') ??
      hosts[0],
  )
}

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
/** A green point for a computer that is there. */
export function Online({ on }: { on: boolean }) {
  const t = useTheme()
  return <View style={[styles.point, { backgroundColor: on ? t.ok : t.ink3 }]} />
}

/** Under a page's title: the computer it is about. */
export function OfComputer({ hostId }: { hostId: string }) {
  const t = useTheme()
  const host = useHosts((s) => s.hosts.find((h) => h.id === hostId))
  return (
    <>
      <SystemMark platform={host?.platform ?? ''} size={12} color={t.ink2} />
      <T lines={1} style={{ fontSize: 13, lineHeight: 17, color: t.ink2 }}>
        {nameOf(host)}
      </T>
    </>
  )
}

/** How much of something is used, as a thin bar. */
export function Bar({ percent, color }: { percent: number; color?: string }) {
  const t = useTheme()
  return (
    <View style={[styles.bar, { backgroundColor: t.sub2 }]}>
      <View
        style={{
          width: `${Math.min(100, Math.max(0, percent))}%`,
          height: '100%',
          borderRadius: 2,
          backgroundColor: color ?? t.on,
        }}
      />
    </View>
  )
}
/** Blue, amber from 70 percent and red from 90, as everywhere an allowance or a load shows. */
export function useLevel() {
  const t = useTheme()
  return (percent: number) =>
    percent >= 90 ? t.meter.red : percent >= 70 ? t.meter.amber : undefined
}
/** Processor, memory and disk beside each other. */
export function Gauges({ load, end }: { load?: HostLoad; end?: ReactNode }) {
  const t = useTheme()
  const now = load && loadOf(load)
  const all: [Text, number | undefined, string | undefined][] = [
    ['CPU', now?.cpu, now && now.cpu >= 90 ? t.meter.red : undefined],
    ['Memory used', now?.memory, now?.worst ? t.meter.red : now?.short ? t.meter.amber : undefined],
    ['Disk', now?.disk, now?.disk && now.disk >= 95 ? t.meter.red : undefined],
  ]
  return (
    <View style={styles.gauges}>
      {all.map(([name, percent, color]) => (
        <View key={name} style={{ flex: 1, gap: 5 }}>
          <View style={styles.between}>
            <T lines={1} style={[styles.small, { color: t.ink2 }]}>
              {say(name)}
            </T>
            <T style={[styles.small, styles.figure, { color: t.ink }]}>
              {percent === undefined ? '–' : `${percent}%`}
            </T>
          </View>
          <Bar percent={percent ?? 0} color={color} />
        </View>
      ))}
      {end}
    </View>
  )
}

const styles = StyleSheet.create({
  point: { width: 7, height: 7, borderRadius: 4 },
  bar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  gauges: { gap: 16, flexDirection: 'row' },
  between: { gap: 4, flexDirection: 'row', justifyContent: 'space-between' },
  small: { fontSize: 12.5, lineHeight: 17 },
  figure: { fontWeight: '600', fontVariant: ['tabular-nums'] },
})
