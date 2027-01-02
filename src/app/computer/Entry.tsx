import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useState } from 'react'
import { StyleSheet, TextInput, View } from 'react-native'
import {
  MEMORY_BODY_CHARS,
  MEMORY_DESCRIPTION_CHARS,
  MEMORY_TITLE_CHARS,
  type MemoryDraft,
} from '@shared/memory'
import { useOnline } from '@/core/computer'
import { ask } from '@/core/net/ask'
import { useHostLists } from '@/core/net/lists'
import { Cap, Card, Foot, Row } from '@/design/Group'
import { Icon } from '@/design/Icon'
import { AgentMark, Big, Press, T } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { plain, useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say } from '@/i18n'
import { when } from '@/i18n/time'
import { openSession, type Pages } from '../nav'
import { Page } from '../Page'
import { confirm, PickRow } from '../session/pickers'
import { Reply } from '../session/Rows'

/** One thing that is remembered, to read and to change. */
export function Entry({ navigation, route }: NativeStackScreenProps<Pages, 'Entry'>) {
  const { hostId, scope, name } = route.params
  const t = useTheme()
  const online = useOnline(hostId)
  const [entry, setEntry] = useState(route.params.entry)
  const [draft, setDraft] = useState<MemoryDraft | undefined>(
    entry ? undefined : { title: '', description: '', body: '' },
  )
  const [busy, setBusy] = useState(false)
  const session = useHostLists(hostId).sessions[entry?.source.sessionId ?? '']
  const fail = failed(say('That did not work'))

  if (draft) {
    const field = (key: keyof MemoryDraft, hint: string, most: number, tall?: boolean) => (
      <TextInput
        value={draft[key]}
        onChangeText={(text) => setDraft({ ...draft, [key]: text })}
        placeholder={hint}
        placeholderTextColor={t.ink3}
        selectionColor={t.blue}
        accessibilityLabel={hint}
        maxLength={most}
        multiline={tall || key === 'description'}
        scrollEnabled={false}
        autoFocus={!entry && key === 'title'}
        style={[
          plain,
          styles.field,
          key === 'title' && { fontWeight: '600' },
          tall && styles.tall,
          { color: t.ink },
        ]}
      />
    )
    const whole = draft.title.trim() && draft.description.trim() && draft.body.trim()
    return (
      <Page
        title={entry ? say('Edit') : say('New entry')}
        sub={name}
        foot={
          <View style={{ flex: 1 }}>
            <Big
              main
              off={!online || busy || !whole}
              name={say('Save')}
              onPress={() => {
                setBusy(true)
                void ask(hostId, 'memory.save', {
                  scope,
                  id: entry?.id ?? null,
                  draft: {
                    title: draft.title.trim(),
                    description: draft.description.trim(),
                    body: draft.body.trim(),
                  },
                })
                  .then((saved) => {
                    setEntry(saved)
                    setDraft(undefined)
                  }, fail)
                  .finally(() => setBusy(false))
              }}
            />
          </View>
        }
      >
        <Card>
          {field('title', say('Title'), MEMORY_TITLE_CHARS)}
          <View style={[styles.rule, { backgroundColor: t.line }]} />
          {field('description', say('In one line: when does it matter?'), MEMORY_DESCRIPTION_CHARS)}
          <View style={[styles.rule, { backgroundColor: t.line }]} />
          {field('body', say('What to know, and why'), MEMORY_BODY_CHARS, true)}
        </Card>
      </Page>
    )
  }

  const { title, description, body, source, updatedAt, readOnly } = entry!
  const remove = () =>
    confirm(
      say('Delete this entry?'),
      say('Agents will not know it any more.'),
      say('Delete'),
      () =>
        void ask(hostId, 'memory.remove', { scope, id: entry!.id }).then(
          () => navigation.goBack(),
          fail,
        ),
    )
  const more = () =>
    showSheet((close) => (
      <>
        <SheetHead title={title} close={close} />
        <View style={{ paddingBottom: 8 }}>
          {scope.layer === 'project' && (
            <PickRow
              icon={<Icon name="globe" size={21} color={t.ink} />}
              name={say('Use it in all projects')}
              onPress={() => {
                close()
                void ask(hostId, 'memory.moveToGlobal', {
                  project: scope.project,
                  id: entry!.id,
                }).then(() => {
                  toast(say('It counts for all projects now'))
                  navigation.goBack()
                }, fail)
              }}
            />
          )}
          <PickRow
            bad
            icon={<Icon name="delete-02" size={21} color={t.badInk} />}
            name={say('Delete')}
            onPress={() => {
              close()
              remove()
            }}
          />
        </View>
      </>
    ))
  return (
    <Page
      title={title}
      sub={name}
      right={online && !readOnly ? [{ icon: 'more', name: 'More', onPress: more }] : undefined}
    >
      <Card style={styles.text}>
        {!!description && (
          <T selectable style={{ fontSize: 15, lineHeight: 22, fontWeight: '500', color: t.ink }}>
            {description}
          </T>
        )}
        {!!body && <Reply markdown={body} />}
        {online && !readOnly && (
          <Press
            hitSlop={8}
            onPress={() => setDraft({ title, description, body })}
            style={styles.edit}
          >
            <Icon name="edit" size={16} color={t.blue} />
            <T style={{ fontSize: 15, lineHeight: 20, color: t.blue }}>{say('Edit')}</T>
          </Press>
        )}
      </Card>
      <Cap>{say('Written by')}</Cap>
      <Card>
        <Row
          first
          icon={
            source.agentId && !source.agentId.startsWith('plugin') ? (
              <AgentMark agentId={source.agentId} size={21} />
            ) : (
              'user'
            )
          }
          name={session?.title ?? (source.agentId ? say('An agent') : say('You'))}
          value={when(updatedAt)}
          onPress={session && (() => openSession(hostId, session.id))}
        />
      </Card>
      <Foot>
        {scope.layer === 'project'
          ? say('Agents that work in {name} read these.', { name })
          : say('Agents read it in every project.')}
      </Foot>
    </Page>
  )
}

const styles = StyleSheet.create({
  text: { gap: 10, paddingHorizontal: 16, paddingVertical: 14 },
  edit: { gap: 6, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center' },
  field: { paddingHorizontal: 16, paddingVertical: 13, fontSize: 16, lineHeight: 22 },
  tall: { minHeight: 180, textAlignVertical: 'top' },
  rule: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
})
