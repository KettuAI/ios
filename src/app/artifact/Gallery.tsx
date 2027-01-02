import { useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { kindOf, TYPES, type Kind } from '@/core/artifact/files'
import {
  changedAt,
  daysLeft,
  grouped,
  keyOf,
  kindsOf,
  sorted,
  type Artifact,
  type Sort,
} from '@/core/artifact/lists'
import { ask, useReadAll } from '@/core/net/ask'
import { useHosts } from '@/core/net/hosts'
import { setPrefs, usePrefs } from '@/core/prefs'
import { Find } from '@/design/Find'
import { Cap, Card, Row, Small } from '@/design/Group'
import { Icon } from '@/design/Icon'
import { Dots, Press, T, tick } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say, type Text } from '@/i18n'
import { when } from '@/i18n/time'
import { navigation } from '../nav'
import { Nothing, Page } from '../Page'
import { usePlace } from '../place'
import { confirm } from '../session/pickers'
import { kindNames, KindPicture } from './Kind'

/** What was made on the computers that are shown, or on one of them, with who can open each. */
export function useArtifacts(deleted = false): { all: Artifact[]; reading: boolean; why?: string } {
  const only = usePlace((s) => s.only)
  const hosts = useHosts((s) => s.hosts)
  const ids = only ? [only] : hosts.map((h) => h.id)
  const lists = useReadAll(
    ids,
    'artifacts.list',
    deleted ? { deleted: true, types: TYPES } : { types: TYPES },
    ['artifacts.changed', 'artifacts.version', 'artifacts.writing'],
  )
  const shared = useReadAll(ids, 'sharing.status', undefined, ['sharing.changed'])
  return useMemo(
    () => ({
      all: lists.flatMap(({ hostId, data }) => {
        const pages = shared.find((s) => s.hostId === hostId)?.data?.published ?? []
        return (data ?? [])
          .filter((a) => !!a.deletedAt === deleted)
          .map((a) => ({ ...a, hostId, page: pages.find((p) => p.id === a.id) }))
      }),
      reading: lists.some((l) => !l.data && !l.failed),
      why: lists.find((l) => !l.data && l.failed)?.failed,
    }),
    [lists, shared, deleted],
  )
}
export const openArtifact = ({ hostId, id }: Pick<Artifact, 'hostId' | 'id'>) =>
  navigation.navigate('Artifact', { hostId, id })

/** What kind it is, and when it changed or that it does now. */
export function Facts({ artifact }: { artifact: Artifact }) {
  const t = useTheme()
  const writing = artifact.editing.length > 0
  const access = artifact.page?.access
  return (
    <View style={styles.facts}>
      <T lines={1} style={[styles.small, { flexShrink: 1, color: t.ink2 }]}>
        {`${say(kindNames[kindOf(artifact)].one)} · ${writing ? say('Being written') : when(changedAt(artifact))}`}
      </T>
      {writing && <Dots size={13} />}
      {!writing && (access === 'public' || access === 'code') && (
        <Icon name={access === 'code' ? 'key' : 'globe'} size={13} color={t.ink3} />
      )}
    </View>
  )
}
function Tile({ artifact }: { artifact: Artifact }) {
  const t = useTheme()
  return (
    <Press dip={0.98} hold={styles.half} onPress={() => openArtifact(artifact)}>
      <KindPicture kind={kindOf(artifact)} width={150} style={{ height: 112 }} />
      <T lines={1} style={[styles.name, { color: t.ink }]}>
        {artifact.title}
      </T>
      <Facts artifact={artifact} />
    </Press>
  )
}

const sorts: Record<Sort, Text> = {
  opened: 'Last opened',
  updated: 'Last changed',
  name: 'By name',
}
export const showOrder = () => showSheet((close) => <Order close={close} />)
function Order({ close }: { close: () => void }) {
  const t = useTheme()
  const order = usePrefs((s) => s.artifacts)
  const pick = (next: Partial<typeof order>) => {
    tick()
    setPrefs({ artifacts: { ...order, ...next } })
  }
  const line = (name: Text, on: boolean, first: boolean, onPress: () => void) => (
    <Row
      key={name}
      first={first}
      plain
      name={say(name)}
      onPress={onPress}
      end={on ? <Icon name="check" size={19} color={t.blue} /> : undefined}
    />
  )
  const ground = { backgroundColor: t.sub, borderWidth: 0 }
  return (
    <>
      <SheetHead title={say('Sort and group')} close={close} />
      <Cap>{say('First')}</Cap>
      <Card style={ground}>
        {(Object.keys(sorts) as Sort[]).map((sort, i) =>
          line(sorts[sort], order.sort === sort, !i, () => pick({ sort })),
        )}
      </Card>
      <Cap>{say('Shown')}</Cap>
      <Card style={[ground, { marginBottom: 4 }]}>
        {line('All together', !order.byProject, true, () => pick({ byProject: false }))}
        {line('By project', order.byProject, false, () => pick({ byProject: true }))}
      </Card>
    </>
  )
}

/** Everything that was made, as pictures of what each is. */
export function Artifacts() {
  const t = useTheme()
  const { all, reading, why } = useArtifacts()
  const gone = useArtifacts(true).all.length
  const order = usePrefs((s) => s.artifacts)
  const opened = usePrefs((s) => s.opened)
  const [kind, setKind] = useState<Kind | null>(null)
  const [find, setFind] = useState<string | null>(null)
  const kinds = kindsOf(all)
  const only = kinds.some((k) => k.kind === kind) ? kind : null
  const shown = useMemo(() => {
    const words = find?.trim().toLowerCase()
    return sorted(
      all.filter(
        (a) =>
          (!only || kindOf(a) === only) &&
          (!words || `${a.title} ${a.project}`.toLowerCase().includes(words)),
      ),
      order.sort,
      opened,
    )
  }, [all, only, find, order.sort, opened])
  const grid = (items: Artifact[]) => (
    <View style={styles.grid}>
      {items.map((a) => (
        <Tile key={keyOf(a)} artifact={a} />
      ))}
    </View>
  )
  return (
    <Page
      title={say('Artifacts')}
      sub={all.length ? say('{n}', { n: all.length }) : undefined}
      waiting
      right={[
        { icon: 'search', name: 'Search', onPress: () => setFind(find === null ? '' : null) },
        { icon: 'filter-horizontal', name: 'Sort and group', onPress: showOrder },
      ]}
    >
      {find !== null && (
        <View style={styles.find}>
          <Find text={find} onChange={setFind} hint={say('Search artifacts')} />
        </View>
      )}
      {kinds.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={styles.chips}
        >
          {[{ kind: null, count: 0 }, ...kinds].map(({ kind: one, count }) => {
            const on = one === only
            return (
              <Press
                key={one ?? 'all'}
                accessibilityState={{ selected: on }}
                onPress={() => (tick(), setKind(one))}
                style={[
                  styles.chip,
                  {
                    backgroundColor: on ? t.blueBg : t.card,
                    borderColor: on ? 'transparent' : t.line,
                  },
                ]}
              >
                <T style={[styles.chipName, { color: on ? t.blue : t.ink2 }]}>
                  {say(one ? kindNames[one].many : 'All')}
                </T>
                {!!count && (
                  <T style={[styles.chipName, { opacity: 0.6, color: on ? t.blue : t.ink2 }]}>
                    {count}
                  </T>
                )}
              </Press>
            )
          })}
        </ScrollView>
      )}
      {shown.length === 0 ? (
        <Nothing
          state={all.length ? 'empty' : reading ? 'reading' : why ? 'failed' : 'empty'}
          words={
            all.length
              ? say('No artifact has this in its name')
              : (why ?? say('Pages, documents and slides that agents make show here'))
          }
        />
      ) : order.byProject ? (
        grouped(shown).map(({ project, items }) => (
          <View key={`${items[0]!.hostId} ${project}`} style={{ marginBottom: 8 }}>
            <Cap>{project ? project.replace(/.*[/\\]/, '') : say('No project')}</Cap>
            {grid(items)}
          </View>
        ))
      ) : (
        grid(shown)
      )}
      {gone > 0 && (
        <Card style={{ marginTop: 16 }}>
          <Row
            first
            icon="delete-02"
            name={say('Recently deleted')}
            value={say('{n}', { n: gone })}
            onPress={() => navigation.navigate('DeletedArtifacts')}
          />
        </Card>
      )}
    </Page>
  )
}

/** What was deleted in the last 30 days, which can still come back. */
export function DeletedArtifacts() {
  const t = useTheme()
  const { all, reading, why } = useArtifacts(true)
  const rows = [...all].sort((a, b) => daysLeft(a) - daysLeft(b))
  const back = (a: Artifact) =>
    ask(a.hostId, 'artifacts.undelete', { id: a.id }).then(
      () => toast(say('It is back in Artifacts')),
      failed(say('It did not come back')),
    )
  const end = (a: Artifact) =>
    confirm(
      say('Delete “{name}” for good?', { name: a.title }),
      say('All its versions go with it. This cannot be undone.'),
      say('Delete for good'),
      () =>
        void ask(a.hostId, 'artifacts.delete', { id: a.id, permanently: true }).catch(
          failed(say('It was not deleted')),
        ),
    )
  return (
    <Page title={say('Recently deleted')} sub={say('Gone for good after 30 days')} waiting>
      {rows.length === 0 ? (
        <Nothing
          state={reading ? 'reading' : why ? 'failed' : 'empty'}
          words={why ?? say('Nothing was deleted in the last 30 days')}
        />
      ) : (
        <Card>
          {rows.map((a, i) => {
            const days = daysLeft(a)
            return (
              <Row
                key={keyOf(a)}
                first={!i}
                icon={
                  <KindPicture
                    kind={kindOf(a)}
                    width={64}
                    style={{ width: 68, height: 46, marginLeft: -7, borderRadius: 12 }}
                  />
                }
                name={a.title}
                note={
                  <T style={[styles.small, { color: days <= 3 ? t.warnInk : t.ink2 }]}>
                    {`${say(kindNames[kindOf(a)].one)} · ${say('{n|day|days} left', { n: days })}`}
                  </T>
                }
                end={<Small name={say('Restore')} onPress={() => void back(a)} />}
                onLongPress={() => end(a)}
              />
            )
          })}
        </Card>
      )}
    </Page>
  )
}

const styles = StyleSheet.create({
  facts: { height: 18, gap: 5, flexDirection: 'row', alignItems: 'center', marginHorizontal: 4 },
  small: { fontSize: 13, lineHeight: 18 },
  half: { width: '50%', paddingHorizontal: 5.5, marginBottom: 16 },
  name: { marginTop: 9, marginHorizontal: 4, fontSize: 15.5, lineHeight: 21, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 10.5 },
  find: { paddingHorizontal: 16, paddingBottom: 12 },
  chips: { gap: 8, paddingHorizontal: 16, paddingBottom: 13 },
  chip: {
    height: 36,
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
  },
  chipName: { fontSize: 14.5, lineHeight: 20, fontWeight: '500' },
})
