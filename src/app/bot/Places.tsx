import { useState } from 'react'
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { BotGrant, BotGrantLevel } from '@shared/bots'
import { BOT_GRANT_LEVELS } from '@shared/bots'
import { levels, samePlace, type PlaceGrant } from '@/core/bots'
import { useRead } from '@/core/net/ask'
import { nameOf, useHosts } from '@/core/net/hosts'
import { Cap, Card, Row } from '@/design/Group'
import { Icon } from '@/design/Icon'
import { Big, Drawing, Press, SystemMark, T, tick } from '@/design/parts'
import { Shade } from '@/design/Shade'
import { SheetHead, showSheet } from '@/design/Sheet'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'

/** Picks what a Bot may touch and how far, on every computer its home reaches. */
export const addPlaces = (
  hostId: string,
  name: string,
  has: BotGrant[],
  add: (grants: BotGrant[]) => void,
) => showSheet((close) => <Places {...{ hostId, name, has, add, close }} />, { scrolls: true })

function Places({
  hostId,
  name,
  has,
  add,
  close,
}: {
  hostId: string
  name: string
  has: BotGrant[]
  add: (grants: BotGrant[]) => void
  close: () => void
}) {
  const t = useTheme()
  const { height } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  const home = useHosts((s) => s.hosts.find((h) => h.id === hostId))
  const { data } = useRead(hostId, 'bots.listTargets', {})
  const [picked, setPicked] = useState<PlaceGrant[]>([])
  const [level, setLevel] = useState<BotGrantLevel>('commands')
  const turn = (grant: PlaceGrant) => {
    tick()
    setPicked((all) =>
      all.some((g) => samePlace(g, grant))
        ? all.filter((g) => !samePlace(g, grant))
        : [...all, grant],
    )
  }
  const ssh = useRead(hostId, 'sshVault.get', undefined)
  const [servers, setServers] = useState<BotGrant[]>([])
  const offered = (ssh.data?.servers ?? []).filter(
    (s) => !has.some((g) => g.kind === 'ssh' && g.serverId === s.id),
  )
  const many = picked.length + servers.length
  return (
    <>
      <SheetHead title={say('What {name} may touch', { name })} close={close} />
      <ScrollView
        style={{ maxHeight: Math.min(360, height * 0.42) }}
        contentContainerStyle={{ paddingTop: 4 }}
      >
        {(data?.targets ?? []).map((target) => {
          const of = { hostId: target.hostId, hostName: target.name }
          const whole: PlaceGrant = { kind: 'computer', ...of, level }
          const rows: [PlaceGrant, string, string | undefined][] = [
            ...target.projects.map((p): [PlaceGrant, string, undefined] => [
              { kind: 'project', ...of, path: p.path, name: p.name, level },
              p.name,
              undefined,
            ]),
            [whole, say('Whole computer'), say('Including projects added later')],
          ]
          const open = rows.filter(([g]) => !has.some((h) => samePlace(h, g)))
          return (
            open.length > 0 && (
              <View key={target.hostId ?? ''}>
                <Cap>{target.self ? nameOf(home) : target.name}</Cap>
                <Card style={{ backgroundColor: t.sub, borderWidth: 0 }}>
                  {open.map(([grant, title, note], i) => (
                    <Row
                      key={title + i}
                      first={!i}
                      plain
                      icon={
                        <View style={styles.pick}>
                          <Tick on={picked.some((g) => samePlace(g, grant))} />
                          {grant.kind === 'computer' ? (
                            <SystemMark platform={target.platform} size={20} />
                          ) : (
                            <Drawing name="repository" size={21} />
                          )}
                        </View>
                      }
                      name={title}
                      note={note}
                      onPress={() => turn(grant)}
                    />
                  ))}
                </Card>
              </View>
            )
          )
        })}
        {offered.length > 0 && (
          <>
            <Cap>{say('SSH servers')}</Cap>
            <Card style={{ backgroundColor: t.sub, borderWidth: 0 }}>
              {offered.map((server, i) => {
                const grant: BotGrant = {
                  kind: 'ssh',
                  serverId: server.id,
                  name: server.name,
                  level: 'exec',
                }
                const on = servers.some((g) => samePlace(g, grant))
                return (
                  <Row
                    key={server.id}
                    first={!i}
                    plain
                    icon={
                      <View style={styles.pick}>
                        <Tick on={on} />
                        <Icon name="server-stack-01" size={20} color={t.ink2} />
                      </View>
                    }
                    name={server.name}
                    note={say('Runs any command there')}
                    onPress={() => {
                      tick()
                      setServers((all) =>
                        on ? all.filter((g) => !samePlace(g, grant)) : [...all, grant],
                      )
                    }}
                  />
                )
              })}
            </Card>
          </>
        )}
      </ScrollView>
      <Shade image={`linear-gradient(${t.sheet}00, ${t.sheet})`} style={styles.fade} />
      <Cap>{say('What it may do there')}</Cap>
      <View style={[styles.levels, { backgroundColor: t.sub }]}>
        {BOT_GRANT_LEVELS.map((l) => (
          <Press
            key={l}
            dip={1}
            hold={{ flex: 1 }}
            accessibilityState={{ selected: l === level }}
            onPress={() => {
              tick()
              setLevel(l)
            }}
            style={[
              styles.level,
              l === level && {
                backgroundColor: t.dark ? t.sub2 : t.card,
                boxShadow: '0 1px 4px rgba(0,0,0,0.1)',
              },
            ]}
          >
            <T
              lines={1}
              style={{
                fontSize: 13,
                lineHeight: 18,
                fontWeight: l === level ? '600' : '400',
                color: l === level ? t.ink : t.ink2,
              }}
            >
              {say(levels[l].name)}
            </T>
          </Press>
        ))}
      </View>
      <T style={[styles.note, { color: t.ink3 }]}>{say(levels[level].note)}</T>
      <View style={{ paddingHorizontal: 16, paddingBottom: Math.max(bottom + 6, 20) }}>
        <Big
          main
          off={!many}
          name={say('Add')}
          onPress={() => {
            close()
            add([...picked.map((g) => ({ ...g, level }) as BotGrant), ...servers])
          }}
        />
      </View>
    </>
  )
}
/** A box that is ticked, before what it picks. */
export function Tick({ on }: { on: boolean }) {
  const t = useTheme()
  return (
    <View
      style={[
        styles.box,
        on ? { backgroundColor: t.on } : { borderWidth: 1.5, borderColor: t.line2 },
      ]}
    >
      {on && <Icon name="check" size={15} color="#ffffff" />}
    </View>
  )
}

const styles = StyleSheet.create({
  fade: { height: 22, marginTop: -22, marginBottom: 8 },
  pick: { gap: 13, flexDirection: 'row', alignItems: 'center' },
  box: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levels: {
    height: 40,
    padding: 3,
    marginHorizontal: 16,
    borderRadius: 14,
    borderCurve: 'continuous',
    flexDirection: 'row',
  },
  level: {
    height: 34,
    borderRadius: 11,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: { paddingHorizontal: 32, paddingTop: 8, paddingBottom: 14, fontSize: 13.5, lineHeight: 18 },
})
