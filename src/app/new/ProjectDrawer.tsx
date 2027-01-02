import { StackActions } from '@react-navigation/native'
import { useState, type ReactNode } from 'react'
import { ScrollView, StyleSheet, TextInput, View } from 'react-native'
import type { Project } from '@shared/agent-host'
import { foldText } from '@shared/search-fold'
import { openProjects, useFresh, workIn } from '@/core/fresh'
import { loadOf, useLoad } from '@/core/load'
import { nameOf, useHosts, type Host } from '@/core/net/hosts'
import { useLists } from '@/core/net/lists'
import { Icon } from '@/design/Icon'
import { Drawing, Press, RowPress, SystemMark, T, tick } from '@/design/parts'
import { Handle, showSheet } from '@/design/Sheet'
import { plain, useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { navigation } from '../nav'
import { connectionWords } from '../pages/Computers'
import { setTab } from '../place'
import { railed, Railed, Slot } from '../session/rail'

const HEIGHT = 482
/** Where a session works: the computers down the left and, beside them, the projects of the one looked at. */
export const showProjects = () =>
  showSheet((close) => <ProjectDrawer close={close} />, { bare: HEIGHT })

function ProjectDrawer({ close }: { close: () => void }) {
  const t = useTheme()
  const { hosts, connections } = useHosts()
  const { hostId, project } = useFresh()
  const all = useLists()
  const [looked, setLooked] = useState(hostId)
  const [query, setQuery] = useState<string | null>(null)
  const host = hosts.find((h) => h.id === looked) ?? hosts[0]
  const online = (id: string) => connections[id]?.state === 'online'
  const shown = (id: string) =>
    openProjects(all[id]?.projects ?? [], id === hostId ? project : null)

  const pick = (id: string, path: string | null) => {
    tick()
    workIn(id, path)
    close()
  }
  const row = (id: string, p: Project, twins: Project[]) => (
    <Row
      key={`${id}/${p.path}`}
      on={id === hostId && p.path === project}
      name={p.name}
      // Two of one name are told apart by where they are.
      note={twins.filter((x) => x.name === p.name).length > 1 ? p.path : undefined}
      onPress={() => pick(id, p.path)}
    >
      <Drawing name={p.repositories?.length ? 'repository' : 'folder'} size={22} />
    </Row>
  )

  const rail =
    hosts.length > 1
      ? hosts.map((h) => (
          <Computer
            key={h.id}
            host={h}
            looked={query === null && h.id === host?.id}
            using={h.id === hostId}
            away={!online(h.id)}
            onPress={() => {
              tick()
              setQuery(null)
              setLooked(h.id)
            }}
          />
        ))
      : undefined
  const words = foldText(query ?? '').trim()
  const groups = hosts
    .filter((h) => online(h.id))
    .map((h) => ({
      host: h,
      projects: shown(h.id).filter((p) => foldText(`${p.name} ${p.path}`).includes(words)),
    }))
    .filter((g) => g.projects.length)
  return (
    <Railed rail={rail}>
      {query !== null ? (
        <>
          <View style={[railed.head, { alignItems: 'center' }]}>
            <View style={[styles.field, { backgroundColor: t.sub }]}>
              <Icon name="search" size={17} color={t.ink3} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                autoFocus
                autoCorrect={false}
                autoCapitalize="none"
                placeholder={say('Search projects')}
                placeholderTextColor={t.ink3}
                selectionColor={t.blue}
                style={[styles.input, plain, { color: t.ink }]}
              />
            </View>
            <HeadButton icon="close" name={say('Close')} onPress={() => setQuery(null)} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 300 }}
          >
            {groups.map((g) => (
              <View key={g.host.id}>
                {hosts.length > 1 && (
                  <View style={styles.group}>
                    <SystemMark platform={g.host.platform} size={13} color={t.ink3} />
                    <T style={{ fontSize: 13, color: t.ink3 }}>{nameOf(g.host)}</T>
                  </View>
                )}
                {g.projects.map((p) => row(g.host.id, p, g.projects))}
              </View>
            ))}
            {!groups.length && (
              <T style={[styles.nothing, { color: t.ink3 }]}>{say('No projects match')}</T>
            )}
          </ScrollView>
        </>
      ) : (
        host && (
          <>
            <Handle>
              <View style={railed.head}>
                <View style={{ flex: 1 }}>
                  <T lines={1} style={[railed.name, { color: t.ink }]}>
                    {nameOf(host)}
                  </T>
                  <Load hostId={host.id} />
                </View>
                {online(host.id) && shown(host.id).length > 0 && (
                  <HeadButton
                    icon="search"
                    name={say('Search projects')}
                    onPress={() => setQuery('')}
                  />
                )}
              </View>
            </Handle>
            {!online(host.id) ? (
              <View style={styles.empty}>
                <SystemMark platform={host.platform} size={34} color={t.ink3} />
                <T style={[styles.away, { color: t.ink3 }]}>
                  {say('Its projects show here once it is connected.')}
                </T>
                <Press
                  onPress={() => {
                    close()
                    navigation.dispatch(StackActions.popToTop())
                    setTab('computers')
                  }}
                  style={[styles.pill, { backgroundColor: t.sub }]}
                >
                  <T style={{ fontSize: 15, fontWeight: '600', color: t.ink }}>
                    {say('Open {name}', { name: nameOf(host) })}
                  </T>
                </Press>
              </View>
            ) : (
              <ScrollView
                key={host.id}
                showsVerticalScrollIndicator={false}
                alwaysBounceVertical={false}
              >
                {shown(host.id).map((p) => row(host.id, p, shown(host.id)))}
                {!shown(host.id).length && (
                  <T style={[styles.nothing, { color: t.ink3 }]}>{say('No projects yet')}</T>
                )}
              </ScrollView>
            )}
            {online(host.id) && (
              <View style={[styles.without, { borderColor: t.line2 }]}>
                <Row
                  on={host.id === hostId && project === null}
                  name={say('No project')}
                  onPress={() => pick(host.id, null)}
                >
                  <Icon name="dashed-line-circle" size={19} color={t.ink2} />
                </Row>
              </View>
            )}
          </>
        )
      )}
    </Railed>
  )
}

function Computer({
  host,
  away,
  ...rest
}: {
  host: Host
  looked: boolean
  using: boolean
  away: boolean
  onPress: () => void
}) {
  const t = useTheme()
  const load = useLoad(host.id)
  const { short, worst } = load ? loadOf(load) : {}
  return (
    <Slot
      name={nameOf(host)}
      faint={away}
      dot={short ? (worst ? t.meter.red : t.meter.amber) : undefined}
      {...rest}
    >
      <SystemMark platform={host.platform} size={22} />
    </Slot>
  )
}
/** How busy the computer is, or why it is not there. */
function Load({ hostId }: { hostId: string }) {
  const t = useTheme()
  const load = useLoad(hostId)
  const connection = useHosts((s) => s.connections[hostId])
  const small = { fontSize: 12, lineHeight: 16, color: t.ink3 }
  if (!load) return <T style={small}>{connectionWords(connection)}</T>
  const { cpu, memory, short, worst } = loadOf(load)
  const value = { fontWeight: '500', color: t.ink2 } as const
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <T style={small}>
        CPU <T style={[small, value]}>{cpu}%</T>
      </T>
      <T style={small}>
        {say('Memory used')}{' '}
        <T style={[small, value, short && { color: worst ? t.badInk : t.warnInk }]}>{memory}%</T>
      </T>
    </View>
  )
}
function HeadButton({
  icon,
  name,
  onPress,
}: {
  icon: 'search' | 'close'
  name: string
  onPress: () => void
}) {
  const t = useTheme()
  return (
    <Press accessibilityLabel={name} onPress={onPress} style={styles.button}>
      <Icon name={icon} size={19} color={t.ink} />
    </Press>
  )
}
function Row({
  on,
  name,
  note,
  onPress,
  children,
}: {
  on: boolean
  name: string
  note?: string
  onPress: () => void
  children: ReactNode
}) {
  const t = useTheme()
  return (
    <RowPress accessibilityState={{ selected: on }} onPress={onPress} style={styles.row}>
      <View style={{ width: 22, alignItems: 'center' }}>{children}</View>
      <T
        lines={1}
        style={{ flexShrink: 1, fontSize: 16, lineHeight: 22, fontWeight: '500', color: t.ink }}
      >
        {name}
      </T>
      <T lines={1} cut="middle" style={{ flex: 1, fontSize: 13, color: t.ink3 }}>
        {note ?? ''}
      </T>
      {on && <Icon name="check" size={16} color={t.blue} />}
    </RowPress>
  )
}

const styles = StyleSheet.create({
  field: {
    flex: 1,
    height: 36,
    gap: 7,
    paddingHorizontal: 11,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: { flex: 1, height: 36, padding: 0, fontSize: 15 },
  button: {
    width: 40,
    height: 40,
    marginRight: -9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  group: {
    gap: 6,
    height: 30,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
  },
  row: {
    minHeight: 44,
    gap: 10,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
  },
  nothing: { paddingVertical: 24, textAlign: 'center', fontSize: 14 },
  without: { paddingVertical: 1.5, borderTopWidth: StyleSheet.hairlineWidth },
  empty: { flex: 1, padding: 20, gap: 12, alignItems: 'center', justifyContent: 'center' },
  away: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  pill: { height: 40, paddingHorizontal: 18, borderRadius: 20, justifyContent: 'center' },
})
