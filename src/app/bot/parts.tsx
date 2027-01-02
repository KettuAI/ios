import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import {
  BOT_GRANT_LEVELS,
  type BotChanges,
  type BotGrant,
  type BotGrantLevel,
  type BotView,
} from '@shared/bots'
import { levels, samePlace, type PlaceGrant } from '@/core/bots'
import { useOnline } from '@/core/computer'
import { ask } from '@/core/net/ask'
import { useHosts } from '@/core/net/hosts'
import { useHostLists } from '@/core/net/lists'
import { baseName } from '@/core/tools'
import { Card, Row } from '@/design/Group'
import { Icon } from '@/design/Icon'
import { Drawing, SystemMark, tick } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { useTheme } from '@/design/theme'
import { failed } from '@/design/Toast'
import { t as say } from '@/i18n'
import { Nothing, Page } from '../Page'
import type { TopAction } from '../Top'

export const useBot = (hostId: string, botId: string): BotView | undefined =>
  useHostLists(hostId).bots.find((b) => b.id === botId)
export const changeBot = (hostId: string, botId: string, changes: BotChanges) =>
  ask(hostId, 'bots.update', { botId, changes })

/** A page about one Bot: its name is under the title. */
export function BotPage({
  hostId,
  botId,
  title,
  right,
  children,
}: {
  hostId: string
  botId: string
  title: string
  right?: TopAction[]
  children: (bot: BotView) => ReactNode
}) {
  const bot = useBot(hostId, botId)
  const online = useOnline(hostId)
  return (
    <Page title={title} sub={bot?.name} right={online ? right : undefined}>
      {bot ? children(bot) : <Nothing state="empty" words={say('This Bot is gone')} />}
    </Page>
  )
}
export const save = (hostId: string, botId: string, changes: BotChanges) =>
  void changeBot(hostId, botId, changes).catch(failed(say('That did not work')))

export const placeName = (grant: PlaceGrant): string =>
  grant.kind === 'computer'
    ? grant.hostName || say('Whole computer')
    : grant.name || baseName(grant.path)
/** What stands for a place: its folder, or the computer it is. */
export function PlaceMark({ hostId, grant }: { hostId: string; grant: PlaceGrant }) {
  const project = useHostLists(grant.hostId ?? hostId).projects.find(
    (p) => 'path' in grant && p.path === grant.path,
  )
  const platform = useHosts((s) => s.hosts.find((h) => h.id === (grant.hostId ?? hostId))?.platform)
  return grant.kind === 'computer' ? (
    <SystemMark platform={platform ?? ''} size={21} />
  ) : (
    <Drawing name={project?.repositories?.length ? 'repository' : 'folder'} size={22} />
  )
}

/** How far a Bot may go in one place. */
export function pickLevel(grant: PlaceGrant, put: (level: BotGrantLevel | null) => void): void {
  showSheet((close) => (
    <>
      <SheetHead title={placeName(grant)} close={close} />
      <Levels
        now={grant.level}
        out
        pick={(level) => {
          close()
          if (level !== grant.level) put(level)
        }}
      />
    </>
  ))
}
export function Levels({
  now,
  out,
  pick,
}: {
  now: BotGrantLevel
  /** It can be taken off the list as well. */
  out?: boolean
  pick: (level: BotGrantLevel | null) => void
}) {
  const t = useTheme()
  return (
    <Card style={[styles.sunk, { backgroundColor: t.sub }]}>
      {[...BOT_GRANT_LEVELS].reverse().map((level, i) => (
        <Row
          key={level}
          first={!i}
          plain
          name={say(levels[level].name)}
          note={say(levels[level].note)}
          end={level === now ? <Icon name="check" size={20} color={t.blue} /> : undefined}
          onPress={() => {
            tick()
            pick(level)
          }}
        />
      ))}
      {out && (
        <Row
          plain
          kind="bad"
          name={say('Keep it out')}
          note={say('Takes it off the list')}
          onPress={() => pick(null)}
        />
      )}
    </Card>
  )
}
/** The grants with one of them set to a level, or gone. */
export const withLevel = (all: BotGrant[], grant: PlaceGrant, level: BotGrantLevel | null) =>
  level === null
    ? all.filter((g) => !samePlace(g, grant))
    : all.map((g) => (samePlace(g, grant) ? ({ ...grant, level } as BotGrant) : g))

const styles = StyleSheet.create({
  sunk: { marginBottom: 4, borderWidth: 0 },
})
export const Tail = () => <View style={{ height: 8 }} />
