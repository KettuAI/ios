import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useState } from 'react'
import { ScrollView, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { BotWorkspaceEntry } from '@shared/bots'
import { ask, useRead } from '@/core/net/ask'
import { Cap, Card, Foot, Row } from '@/design/Group'
import { Drawing, T } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { MONO, useTheme } from '@/design/theme'
import { failed } from '@/design/Toast'
import { t as say, type Text } from '@/i18n'
import { bytes } from '@/i18n/number'
import { when } from '@/i18n/time'
import type { Pages } from '../nav'
import { Nothing } from '../Page'
import { confirm, showMenu } from '../session/pickers'
import { Reply } from '../session/Rows'
import { BotPage } from './parts'

const parts: ['notes' | 'inbox' | 'temp', Text][] = [
  ['notes', 'Its notes'],
  ['inbox', 'What you sent it'],
  ['temp', 'For a while'],
]
/** What lies in a Bot's own folder. */
export function BotFiles({ route }: NativeStackScreenProps<Pages, 'BotFiles'>) {
  const { hostId, botId } = route.params
  const space = useRead(hostId, 'bots.spaceList', { botId }, ['bot.changed'])
  const all = space.data
  const more = (entry: BotWorkspaceEntry) =>
    showMenu(entry.name, [
      [
        {
          icon: 'delete-02',
          name: say('Delete'),
          bad: true,
          onPress: () =>
            confirm(
              say('Delete {name}?', { name: entry.name }),
              say('It goes from the computer too and cannot be brought back.'),
              say('Delete'),
              () =>
                void ask(hostId, 'bots.workspaceClean', { botId, path: entry.path }).then(
                  space.again,
                  failed(say('That did not work')),
                ),
            ),
        },
      ],
    ])
  const some = all && parts.some(([key]) => all[key].length)
  return (
    <BotPage {...{ hostId, botId }} title={say('Files')}>
      {(bot) =>
        some ? (
          <>
            {parts.map(
              ([key, name]) =>
                all[key].length > 0 && (
                  <FilesOf key={key} {...{ hostId, botId, more }} name={say(name)} all={all[key]} />
                ),
            )}
            <Foot>{say('{size} in all', { size: bytes(all.totalBytes) })}</Foot>
          </>
        ) : (
          <Nothing
            state={all ? 'empty' : space.failed ? 'failed' : 'reading'}
            words={
              space.failed ??
              say('What {name} writes for itself and what you send it lies here.', {
                name: bot.name,
              })
            }
            again={space.again}
          />
        )
      }
    </BotPage>
  )
}
function FilesOf({
  hostId,
  botId,
  name,
  all,
  more,
}: {
  hostId: string
  botId: string
  name: string
  all: BotWorkspaceEntry[]
  more: (entry: BotWorkspaceEntry) => void
}) {
  return (
    <>
      <Cap>{name}</Cap>
      <Card>
        {all.map((entry, i) => (
          <Row
            key={entry.path}
            first={!i}
            plain
            icon={entry.kind === 'folder' ? <Drawing name="folder" size={22} /> : 'file'}
            name={entry.name}
            note={`${entry.kind === 'folder' ? say('{n|file|files}', { n: entry.itemCount ?? 0 }) : bytes(entry.size)} · ${when(entry.updatedAt)}`}
            onPress={() =>
              showSheet((close) => <Look {...{ hostId, botId, entry, close }} />, { scrolls: true })
            }
            onLongPress={() => more(entry)}
          />
        ))}
      </Card>
    </>
  )
}

/** What is in a file, or what lies in a folder. */
function Look({
  hostId,
  botId,
  entry,
  close,
}: {
  hostId: string
  botId: string
  entry: BotWorkspaceEntry
  close: () => void
}) {
  const t = useTheme()
  const { height } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  const [at, setAt] = useState([entry])
  const now = at.at(-1)!
  const folder = now.kind === 'folder'
  const list = useRead(folder ? hostId : undefined, 'bots.workspaceList', {
    botId,
    path: now.path,
  })
  const file = useRead(folder ? undefined : hostId, 'bots.workspaceRead', {
    botId,
    path: now.path,
  })
  return (
    <>
      <SheetHead
        title={now.name}
        close={close}
        back={at.length > 1 ? () => setAt(at.slice(0, -1)) : undefined}
      />
      <ScrollView
        style={{ maxHeight: height * 0.6 }}
        contentContainerStyle={{ paddingBottom: bottom + 16 }}
      >
        {folder ? (
          list.data ? (
            <Card style={{ backgroundColor: t.sub, borderWidth: 0 }}>
              {list.data.entries.map((e, i) => (
                <Row
                  key={e.path}
                  first={!i}
                  plain
                  icon={e.kind === 'folder' ? <Drawing name="folder" size={22} /> : 'file'}
                  name={e.name}
                  value={e.kind === 'folder' ? undefined : bytes(e.size)}
                  onPress={() => setAt([...at, e])}
                />
              ))}
              {!list.data.entries.length && <Row first name={say('Nothing here yet')} />}
            </Card>
          ) : (
            <Nothing state={list.failed ? 'failed' : 'reading'} words={list.failed} />
          )
        ) : file.data ? (
          file.data.binary ? (
            <Nothing state="empty" words={say('This file can only be opened on the computer.')} />
          ) : /\.(md|markdown)$/i.test(now.name) ? (
            <View style={{ paddingHorizontal: 22 }}>
              <Reply markdown={file.data.content} />
            </View>
          ) : (
            <T
              selectable
              style={{
                paddingHorizontal: 22,
                fontFamily: MONO,
                fontSize: 13,
                lineHeight: 20,
                color: t.ink,
              }}
            >
              {file.data.content}
            </T>
          )
        ) : (
          <Nothing state={file.failed ? 'failed' : 'reading'} words={file.failed} />
        )}
      </ScrollView>
    </>
  )
}
