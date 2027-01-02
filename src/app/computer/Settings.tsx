import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useState } from 'react'
import { View } from 'react-native'
import { agentsOf, setSettings, useOnline, useSettings } from '@/core/computer'
import { ask, useRead } from '@/core/net/ask'
import { nameOf, unpair, useHosts } from '@/core/net/hosts'
import { useMine } from '@/core/net/identity'
import { useHostLists } from '@/core/net/lists'
import { Cap, Card, Foot, Row, Small } from '@/design/Group'
import type { IconName } from '@/design/Icon'
import { AgentMark, Big, Dots, tick } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { failed, toast } from '@/design/Toast'
import { t as say, type Text } from '@/i18n'
import { bytes } from '@/i18n/number'
import { when } from '@/i18n/time'
import { navigation, type Pages } from '../nav'
import { Nothing, Page } from '../Page'
import { confirm, PickRow } from '../session/pickers'
import { OfComputer } from './parts'

/** What is set on a computer, in groups. */
export function ComputerSettings({ route }: NativeStackScreenProps<Pages, 'ComputerSettings'>) {
  const { hostId } = route.params
  const online = useOnline(hostId)
  const host = useHosts((s) => s.hosts.find((h) => h.id === hostId))
  const settings = useSettings(hostId)
  const agents = agentsOf(useHostLists(hostId).agents, settings?.agentOrder)
  const memory = useRead(hostId, 'memory.overview', undefined, ['memory.changed']).data
  const remote = useRead(hostId, 'remote.status', undefined).data
  const storage = useRead(hostId, 'storage.scan', undefined).data
  const info = useRead(hostId, 'host.info', undefined).data
  const entries = memory && memory.global.length + memory.projects.reduce((n, p) => n + p.count, 0)
  const first = agents.find((a) => a.id === settings?.general.defaultAgent)
  const fail = failed(say('That did not work'))
  return (
    <Page title={say('Settings of the computer')} sub={<OfComputer hostId={hostId} />}>
      <Cap>{say('Agents')}</Cap>
      <Card>
        <Row
          first
          icon="sparkles"
          name={say('Agents')}
          value={agents.length ? String(agents.length) : undefined}
          onPress={() => navigation.navigate('Agents', { hostId })}
        />
        {settings && (
          <Row
            icon="new-session"
            name={say('New sessions use')}
            value={first?.name ?? say('The last one used')}
            onPress={() =>
              showSheet((close) => (
                <>
                  <SheetHead title={say('New sessions use')} close={close} />
                  <View style={{ paddingBottom: 8 }}>
                    {[null, ...agents.filter((a) => !a.disabled)].map((agent) => (
                      <PickRow
                        key={agent?.id ?? ''}
                        icon={agent && <AgentMark agentId={agent.id} size={21} />}
                        name={agent?.name ?? say('The last one used')}
                        on={(agent?.id ?? null) === (settings.general.defaultAgent ?? null)}
                        onPress={() => {
                          tick()
                          close()
                          if (online)
                            void setSettings(hostId, {
                              general: { defaultAgent: agent?.id ?? null },
                            }).catch(fail)
                        }}
                      />
                    ))}
                  </View>
                </>
              ))
            }
          />
        )}
        <Row
          icon="memory"
          name={say('Memory')}
          value={entries === undefined ? undefined : say('{n|entry|entries}', { n: entries })}
          onPress={() => navigation.navigate('Memory', { hostId })}
        />
        <Row
          icon="shield"
          name={say('Permissions')}
          onPress={() => navigation.navigate('Permissions', { hostId })}
        />
      </Card>
      <Cap>{say('This computer')}</Cap>
      <Card>
        <Row
          first
          icon="phone"
          name={say('Devices that can connect')}
          value={remote && String(remote.devices.length)}
          onPress={() => navigation.navigate('Devices', { hostId })}
        />
        <Row
          icon="hard-drive"
          name={say('Storage')}
          value={storage && bytes(storage.totalBytes)}
          onPress={() => navigation.navigate('Storage', { hostId })}
        />
        <Row
          icon="info"
          name={say('Kettu on it')}
          value={info?.version ?? host?.version}
          note={info?.system}
        />
      </Card>
      <Card>
        <Row
          first
          icon="delete-02"
          kind="bad"
          plain
          name={say('Remove it from this phone')}
          onPress={() =>
            confirm(
              say('Remove {computer}?', { computer: nameOf(host) }),
              say('Its sessions stay on the computer. To use it here again, scan a new code.'),
              say('Remove'),
              () => {
                navigation.navigate('Root')
                void unpair(hostId)
              },
            )
          }
        />
      </Card>
    </Page>
  )
}

const faces: Record<string, IconName> = { desktop: 'laptop', web: 'globe' }
/** The phones, browsers and computers that were let in. */
export function Devices({ route }: NativeStackScreenProps<Pages, 'Devices'>) {
  const { hostId } = route.params
  const { data, failed: wrong, again } = useRead(hostId, 'remote.status', undefined)
  const mine = useMine()
  return (
    <Page title={say('Devices that can connect')} sub={<OfComputer hostId={hostId} />}>
      {data ? (
        <>
          <Card>
            {[...data.devices]
              .sort((a, b) => Number(b.id === mine) - Number(a.id === mine))
              .map((device, i) => (
                <Row
                  key={device.id}
                  first={!i}
                  icon={faces[device.kind] ?? 'phone'}
                  name={device.name}
                  note={[device.model, device.platform].filter(Boolean).join(' · ')}
                  value={
                    device.id === mine
                      ? say('This phone')
                      : data.online.includes(device.id)
                        ? say('Connected')
                        : device.lastConnectedAt
                          ? when(device.lastConnectedAt)
                          : undefined
                  }
                />
              ))}
          </Card>
          <Foot>{say('To add or remove a device, open “Add device” on the computer.')}</Foot>
        </>
      ) : (
        <Nothing state={wrong ? 'failed' : 'reading'} words={wrong} again={again} />
      )}
    </Page>
  )
}

const parts: Record<string, { name: Text; note: Text }> = {
  threads: { name: 'Sessions', note: 'What was said and done. It is never cleaned.' },
  rotatedLogs: { name: 'Old logs', note: 'What the app wrote down about itself.' },
  caches: { name: 'Caches', note: 'Made again when they are needed.' },
  staleUpdates: { name: 'Old updates', note: 'Installers that were used already.' },
  searchIndex: { name: 'Search index', note: 'Written anew and smaller, nothing is lost.' },
}
/** What Kettu keeps on a computer's disk, and what of it can go. */
export function Storage({ route }: NativeStackScreenProps<Pages, 'Storage'>) {
  const { hostId } = route.params
  const online = useOnline(hostId)
  const { data, failed: wrong, again } = useRead(hostId, 'storage.scan', undefined)
  const [busy, setBusy] = useState('')
  const cleanable = data?.categories.filter((c) => c.cleanable && c.bytes > 0) ?? []
  const clean = (id: string, which: typeof cleanable) => {
    setBusy(id)
    void ask(hostId, 'storage.clean', {
      categories: which.flatMap((c) => (c.id === 'threads' ? [] : [c.id])),
    })
      .then(
        () => {
          toast(say('Cleaned'))
          again()
        },
        failed(say('That did not work')),
      )
      .finally(() => setBusy(''))
  }
  return (
    <Page
      title={say('Storage')}
      sub={data ? bytes(data.totalBytes) : <OfComputer hostId={hostId} />}
      foot={
        cleanable.length > 1 && (
          <View style={{ flex: 1 }}>
            <Big
              main
              off={!online || !!busy}
              name={say('Clean {size}', { size: bytes(data!.cleanableBytes) })}
              onPress={() => clean('all', cleanable)}
            />
          </View>
        )
      }
    >
      {data ? (
        <Card>
          {data.categories.map((category, i) => {
            const part = parts[category.id]
            return (
              <Row
                key={category.id}
                first={!i}
                name={part ? say(part.name) : category.id}
                note={part && say(part.note)}
                value={bytes(category.bytes)}
                end={
                  cleanable.includes(category) ? (
                    busy === category.id || busy === 'all' ? (
                      <Dots />
                    ) : (
                      <Small
                        main={false}
                        off={!online || !!busy}
                        name={say('Clean')}
                        onPress={() => clean(category.id, [category])}
                      />
                    )
                  ) : undefined
                }
              />
            )
          })}
        </Card>
      ) : (
        <Nothing state={wrong ? 'failed' : 'reading'} words={wrong} again={again} />
      )}
    </Page>
  )
}
