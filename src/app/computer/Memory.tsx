import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useEffect, useState } from 'react'
import type { MemoryEntry, MemoryScope } from '@shared/memory'
import { useOnline } from '@/core/computer'
import { scopeKey, useFound } from '@/core/memory'
import { ask, useRead } from '@/core/net/ask'
import { Find } from '@/design/Find'
import { Cap, Card, Foot, Row } from '@/design/Group'
import { failed } from '@/design/Toast'
import { t as say } from '@/i18n'
import { navigation, type Pages } from '../nav'
import { Nothing, Page } from '../Page'
import { Switch } from '../session/pickers'
import { OfComputer } from './parts'

const FEW = 4
/** What the agents of a computer remember: for every project, then project by project. */
export function Memory({ route }: NativeStackScreenProps<Pages, 'Memory'>) {
  const { hostId } = route.params
  const online = useOnline(hostId)
  const {
    data,
    failed: wrong,
    again,
  } = useRead(hostId, 'memory.overview', undefined, ['memory.changed'])
  const [text, setText] = useState('')
  const found = useFound(hostId, text, data)
  if (!data)
    return (
      <Page title={say('Memory')} sub={<OfComputer hostId={hostId} />}>
        <Nothing state={wrong ? 'failed' : 'reading'} words={wrong} again={again} />
      </Page>
    )
  const all = say('All projects')
  const projects = data.projects.filter((p) => p.count || p.countUnknown)
  const nameOf = (scope: MemoryScope) =>
    scope.layer === 'project'
      ? (projects.find((p) => p.path === scope.project)?.name ?? scope.project)
      : all
  const count = data.global.length + projects.reduce((n, p) => n + p.count, 0)
  return (
    <Page
      title={say('Memory')}
      sub={say('{n|entry|entries}', { n: count })}
      right={
        online
          ? [
              {
                icon: 'plus',
                name: 'New entry',
                onPress: () =>
                  navigation.navigate('Entry', { hostId, scope: { layer: 'global' }, name: all }),
              },
            ]
          : undefined
      }
    >
      {count > 0 && <Find text={text} onChange={setText} hint={say('Find an entry')} />}
      {text.trim() ? (
        !found ? (
          <Nothing state="reading" />
        ) : found.length ? (
          found.map(({ scope, entries }) => (
            <Entries
              key={scopeKey(scope)}
              hostId={hostId}
              scope={scope}
              name={nameOf(scope)}
              entries={entries}
            />
          ))
        ) : (
          <Nothing state="empty" words={say('Nothing found')} />
        )
      ) : (
        <>
          {data.global.length > 0 && (
            <Entries
              hostId={hostId}
              scope={{ layer: 'global' }}
              name={all}
              entries={data.global.slice(0, FEW)}
              count={data.global.length}
            />
          )}
          {projects.map((p) => (
            <Project key={p.path} hostId={hostId} path={p.path} name={p.name} count={p.count} />
          ))}
          {!count && (
            <Nothing
              state="empty"
              words={say('Agents write here what later sessions should know.')}
            />
          )}
        </>
      )}
      <Card>
        <Row
          first
          name={say('Memory is on')}
          note={say('Agents read it at the start of a session, and add to it.')}
          end={
            <Switch
              on={data.enabled}
              label={say('Memory is on')}
              onChange={(enabled) =>
                online &&
                void ask(hostId, 'memory.setEnabled', { enabled }).then(
                  again,
                  failed(say('That did not work')),
                )
              }
            />
          }
        />
      </Card>
    </Page>
  )
}

function Project({
  hostId,
  path,
  name,
  count,
}: {
  hostId: string
  path: string
  name: string
  count: number
}) {
  const scope: MemoryScope = { layer: 'project', project: path }
  const { data } = useRead(hostId, 'memory.list', { scope, limit: FEW }, ['memory.changed'])
  return (
    <Entries
      hostId={hostId}
      scope={scope}
      name={name}
      entries={data?.slice(0, FEW) ?? []}
      count={count}
    />
  )
}

function Entries({
  hostId,
  scope,
  name,
  entries,
  count = 0,
}: {
  hostId: string
  scope: MemoryScope
  name: string
  entries: MemoryEntry[]
  count?: number
}) {
  return (
    <>
      <Cap>{name}</Cap>
      <Card>
        {entries.map((entry, i) => (
          <Entry key={entry.id} first={!i} {...{ hostId, scope, name, entry }} />
        ))}
        {count > entries.length && (
          <Row
            first={!entries.length}
            kind="blue"
            name={say('All {n}', { n: count })}
            onPress={() => navigation.navigate('Layer', { hostId, scope, name })}
          />
        )}
      </Card>
    </>
  )
}
const Entry = ({
  first,
  ...at
}: {
  first: boolean
  hostId: string
  scope: MemoryScope
  name: string
  entry: MemoryEntry
}) => (
  <Row
    first={first}
    plain
    name={at.entry.title}
    note={at.entry.description || undefined}
    onPress={() => navigation.navigate('Entry', at)}
  />
)

const PAGE = 50
/** Every entry of one project. */
export function Layer({ route }: NativeStackScreenProps<Pages, 'Layer'>) {
  const { hostId, scope, name } = route.params
  const online = useOnline(hostId)
  const first = useRead(hostId, 'memory.query', { scope, limit: PAGE }, ['memory.changed'])
  const [later, setLater] = useState<{ items: MemoryEntry[]; more: boolean }>()
  const [busy, setBusy] = useState(false)
  useEffect(() => setLater(undefined), [first.data])
  const items = [...(first.data?.items ?? []), ...(later?.items ?? [])]
  const more = later ? later.more : first.data?.hasMore
  return (
    <Page
      title={name}
      sub={say('Memory')}
      right={
        online
          ? [
              {
                icon: 'plus',
                name: 'New entry',
                onPress: () => navigation.navigate('Entry', { hostId, scope, name }),
              },
            ]
          : undefined
      }
    >
      {items.length ? (
        <Card>
          {items.map((entry, i) => (
            <Entry key={entry.id} first={!i} {...{ hostId, scope, name, entry }} />
          ))}
          {more && (
            <Row
              kind="blue"
              plain
              name={busy ? say('Reading') : say('Show more')}
              onPress={() => {
                if (busy) return
                setBusy(true)
                void ask(hostId, 'memory.query', { scope, limit: PAGE, offset: items.length })
                  .then(
                    (next) =>
                      setLater({
                        items: [...(later?.items ?? []), ...next.items],
                        more: next.hasMore,
                      }),
                    failed(say('That did not work')),
                  )
                  .finally(() => setBusy(false))
              }}
            />
          )}
        </Card>
      ) : (
        <Nothing
          state={first.failed ? 'failed' : first.data ? 'empty' : 'reading'}
          words={first.failed ?? say('Nothing here yet')}
          again={first.again}
        />
      )}
      {scope.layer === 'project' && (
        <Foot>{say('Agents that work in {name} read these.', { name })}</Foot>
      )}
    </Page>
  )
}
