import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useState } from 'react'
import type { ComputerPermission } from '@shared/computer-use'
import { setSettings, useOnline, useSettings } from '@/core/computer'
import { ask, useRead } from '@/core/net/ask'
import { nameOf, useHosts } from '@/core/net/hosts'
import { useHostLists } from '@/core/net/lists'
import { Cap, Card, Foot, Row, Small } from '@/design/Group'
import type { IconName } from '@/design/Icon'
import { failed } from '@/design/Toast'
import { t as say } from '@/i18n'
import type { SettingsPatch } from '@shared/settings'
import { navigation, type Pages } from '../nav'
import { Nothing, Page } from '../Page'
import { Switch } from '../session/pickers'
import { OfComputer } from './parts'

/** What agents may do on a computer, and what they were always allowed. */
export function Permissions({ route }: NativeStackScreenProps<Pages, 'Permissions'>) {
  const { hostId } = route.params
  const online = useOnline(hostId)
  const host = useHosts((s) => s.hosts.find((h) => h.id === hostId))
  const settings = useSettings(hostId)
  const use = useRead(hostId, 'computer.status', undefined).data
  const devices = useRead(hostId, 'devices.allowed', {}).data?.deviceIds
  const pages = useRead(hostId, 'artifacts.consents', undefined, ['artifacts.consentsChanged']).data
  const bots = useHostLists(hostId).bots
  if (!settings)
    return (
      <Page title={say('Permissions')} sub={<OfComputer hostId={hostId} />}>
        <Nothing state="reading" />
      </Page>
    )
  const set = (patch: SettingsPatch) =>
    online && void setSettings(hostId, patch).catch(failed(say('That did not work')))
  const toggle = (on: boolean, label: string, patch: (on: boolean) => SettingsPatch) => (
    <Switch on={on} label={label} onChange={(next) => set(patch(next))} />
  )
  const { strictPermissions: strict, agentPasswords: passwords } = settings.general
  const computer = settings.computerUse
  const many = (n?: number) => (n === undefined ? undefined : n ? String(n) : say('None'))
  const own: [string, IconName, ComputerPermission | string | null | undefined][] = [
    [say('Accessibility'), 'cursor-pointer-01', use?.accessibility],
    [say('Screen recording'), 'eye', use?.screenRecording],
    [say('Full disk access'), 'database-01', use?.fullDiskAccess],
  ]
  const mac = host?.platform === 'darwin' ? own.filter(([, , has]) => has && has !== 'unknown') : []
  return (
    <Page title={say('Permissions')} sub={<OfComputer hostId={hostId} />}>
      <Cap>{say('Agents')}</Cap>
      <Card>
        {strict !== undefined && (
          <Row
            first
            name={say('Ask more strictly')}
            note={say('Before anything that is not only reading.')}
            end={toggle(strict, say('Ask more strictly'), (on) => ({
              general: { strictPermissions: on },
            }))}
          />
        )}
        {computer && (
          <Row
            first={strict === undefined}
            name={say('Use the computer')}
            note={
              use
                ? say('Agents see and use the apps on it.')
                : say('That needs the desktop app on {computer}.', { computer: nameOf(host) })
            }
            end={toggle(computer.enabled, say('Use the computer'), (on) => ({
              computerUse: { enabled: on },
            }))}
          />
        )}
        <Row
          first={strict === undefined && !computer}
          name={say('Type passwords')}
          note={say('You are still asked each time.')}
          end={toggle(passwords, say('Type passwords'), (on) => ({
            general: { agentPasswords: on },
          }))}
        />
      </Card>
      <Cap>{say('Always allowed')}</Cap>
      <Card>
        {computer && (
          <Row
            first
            icon="grid-view"
            name={say('Apps')}
            value={many(computer.allowedApps.length)}
            onPress={() => navigation.navigate('Allowed', { hostId, of: 'apps' })}
          />
        )}
        <Row
          first={!computer}
          icon="phone"
          name={say('Phones and simulators')}
          value={many(devices?.length)}
          onPress={() => navigation.navigate('Allowed', { hostId, of: 'devices' })}
        />
        <Row
          icon="layers"
          name={say('Pages of artifacts')}
          value={many(pages?.length)}
          onPress={() => navigation.navigate('Allowed', { hostId, of: 'pages' })}
        />
      </Card>
      <Foot>
        {say('What you answered “Always allow” to. Take one back and the agent asks again.')}
      </Foot>
      {mac.length > 0 && (
        <>
          <Cap>{say('From macOS itself')}</Cap>
          <Card>
            {mac.map(([name, icon, has], i) => (
              <Row
                key={name}
                first={!i}
                icon={icon}
                name={name}
                value={has === 'granted' ? say('On') : say('Off')}
              />
            ))}
          </Card>
          <Foot>{say('Only the Mac can change these.')}</Foot>
        </>
      )}
    </Page>
  )
}

const kinds = {
  apps: {
    title: 'Apps',
    about: 'Apps that agents see and use without asking.',
    none: 'No app is always allowed.',
  },
  devices: {
    title: 'Phones and simulators',
    about: 'Devices that agents use without asking.',
    none: 'No device is always allowed.',
  },
  pages: {
    title: 'Pages of artifacts',
    about: 'Pages that read project files or ask an agent without asking you.',
    none: 'No page is always allowed.',
  },
} as const
/** What was always allowed of one kind, each to be taken back. */
export function Allowed({ route }: NativeStackScreenProps<Pages, 'Allowed'>) {
  const { hostId, of } = route.params
  const { title, about, none } = kinds[of]
  const online = useOnline(hostId)
  const settings = useSettings(hostId)
  const devices = useRead(hostId, 'devices.allowed', {})
  const here = useRead(hostId, 'devices.list', {}).data
  const pages = useRead(hostId, 'artifacts.consents', undefined, ['artifacts.consentsChanged'])
  const [busy, setBusy] = useState('')
  const apps = settings?.computerUse?.allowedApps
  const items:
    { id: string; name: string; note?: string; back: () => Promise<unknown> }[] | undefined =
    of === 'apps'
      ? apps?.map((app) => ({
          id: app.id,
          name: app.name || app.id,
          note: app.id,
          back: () =>
            setSettings(hostId, {
              computerUse: { allowedApps: apps.filter((a) => a.id !== app.id) },
            }),
        }))
      : of === 'devices'
        ? devices.data?.deviceIds.map((id) => {
            const device = here?.find((d) => d.id === id)
            return {
              id,
              name: device?.name ?? id,
              note: device ? (device.osVersion ?? undefined) : say('Not at this computer now'),
              back: () =>
                ask(hostId, 'devices.forget', { deviceId: id }).then(() => devices.again()),
            }
          })
        : pages.data?.map((page) => ({
            id: page.artifactId,
            name: page.title,
            note: page.capabilities
              .map((c) => (c === 'files' ? say('Reads files') : say('Asks an agent')))
              .join(' · '),
            back: () =>
              ask(hostId, 'artifacts.revokeConsent', { id: page.artifactId }).then(() =>
                pages.again(),
              ),
          }))
  return (
    <Page title={say(title)} sub={<OfComputer hostId={hostId} />}>
      {!items ? (
        <Nothing state="reading" />
      ) : !items.length ? (
        <Nothing state="empty" words={say(none)} />
      ) : (
        <>
          <Card>
            {items.map(({ id, name, note, back }, i) => (
              <Row
                key={id}
                first={!i}
                name={name}
                note={note}
                end={
                  <Small
                    main={false}
                    off={!online || busy === id}
                    name={say('Take back')}
                    onPress={() => {
                      setBusy(id)
                      void back()
                        .catch(failed(say('That did not work')))
                        .finally(() => setBusy(''))
                    }}
                  />
                }
              />
            ))}
          </Card>
          <Foot>{say(about)}</Foot>
        </>
      )}
    </Page>
  )
}
