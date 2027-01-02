import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { MemoryScope } from '@shared/memory'
import { ask, useRead } from '@/core/net/ask'
import { Find } from '@/design/Find'
import { Cap, Card, Foot, Row } from '@/design/Group'
import { Press, T } from '@/design/parts'
import { Icon } from '@/design/Icon'
import { useTheme } from '@/design/theme'
import { failed } from '@/design/Toast'
import { t as say } from '@/i18n'
import { navigation, type Pages } from '../nav'
import { Nothing } from '../Page'
import { BotPage } from './parts'

/** What a Bot remembers in all of its chats, with what it asks to remember on top. */
export function BotMemory({ route }: NativeStackScreenProps<Pages, 'BotMemory'>) {
  const t = useTheme()
  const { hostId, botId } = route.params
  const scope: MemoryScope = { layer: 'bot', botId }
  const all = useRead(hostId, 'memory.list', { scope, limit: 50 }, ['memory.changed'])
  const asked = useRead(hostId, 'bots.memoryProposals', { botId }, ['bot.memoryProposals'])
  const [text, setText] = useState('')
  const words = text.trim().toLowerCase()
  const entries = (all.data ?? []).filter((e) =>
    [e.title, e.description, e.body].some((part) => part.toLowerCase().includes(words)),
  )
  const answer = (sessionId: string, entryId: string, decision: 'remember' | 'skip') =>
    void ask(hostId, 'bots.answerMemoryProposal', { botId, sessionId, entryId, decision }).then(
      () => {
        asked.again()
        all.again()
      },
      failed(say('That did not work')),
    )
  return (
    <BotPage
      {...{ hostId, botId }}
      title={say('Remembered')}
      right={[
        {
          icon: 'plus',
          name: 'New entry',
          onPress: () => navigation.navigate('Entry', { hostId, scope, name: say('Remembered') }),
        },
      ]}
    >
      {(bot) => (
        <>
          {(all.data?.length ?? 0) > 5 && (
            <Find text={text} onChange={setText} hint={say('Find an entry')} />
          )}
          {!words && !!asked.data?.length && (
            <>
              <Cap>{say('Waits for you')}</Cap>
              {asked.data.map((p) => (
                <Card key={p.entryId} style={styles.asked}>
                  <T style={{ fontSize: 16, lineHeight: 22, fontWeight: '500', color: t.ink }}>
                    {p.title}
                  </T>
                  <T style={{ fontSize: 14, lineHeight: 20, color: t.ink2 }}>{p.description}</T>
                  <View style={styles.two}>
                    <Press
                      hold={{ flex: 1 }}
                      onPress={() => answer(p.sessionId, p.entryId, 'skip')}
                      style={[styles.answer, { backgroundColor: t.badBg }]}
                    >
                      <Icon name="close" size={16} color={t.badInk} />
                      <T style={[styles.word, { color: t.badInk }]}>{say('Do not')}</T>
                    </Press>
                    <Press
                      hold={{ flex: 1 }}
                      onPress={() => answer(p.sessionId, p.entryId, 'remember')}
                      style={[styles.answer, { backgroundColor: t.okBg }]}
                    >
                      <Icon name="check" size={17} color={t.okInk} />
                      <T style={[styles.word, { color: t.okInk }]}>{say('Remember')}</T>
                    </Press>
                  </View>
                </Card>
              ))}
            </>
          )}
          {entries.length > 0 ? (
            <>
              <Cap>{say('For all of its chats')}</Cap>
              <Card>
                {entries.map((entry, i) => (
                  <Row
                    key={entry.id}
                    first={!i}
                    plain
                    name={entry.title}
                    note={entry.description || undefined}
                    onPress={() =>
                      navigation.navigate('Entry', { hostId, scope, name: bot.name, entry })
                    }
                  />
                ))}
                {!words && bot.memoryCount > entries.length && (
                  <Row
                    kind="blue"
                    name={say('All {n}', { n: bot.memoryCount })}
                    onPress={() => navigation.navigate('Layer', { hostId, scope, name: bot.name })}
                  />
                )}
              </Card>
              <Foot>
                {say('What belongs to a project is kept with the project, for everyone there.')}
              </Foot>
            </>
          ) : (
            !asked.data?.length && (
              <Nothing
                state={all.data ? 'empty' : all.failed ? 'failed' : 'reading'}
                words={
                  all.failed ??
                  (words
                    ? say('Nothing found')
                    : say('{name} writes down here what it should not ask twice.', {
                        name: bot.name,
                      }))
                }
                again={all.again}
              />
            )
          )}
        </>
      )}
    </BotPage>
  )
}

const styles = StyleSheet.create({
  asked: { gap: 2, paddingHorizontal: 16, paddingVertical: 14 },
  two: { gap: 10, paddingTop: 12, flexDirection: 'row' },
  answer: {
    height: 42,
    gap: 7,
    borderRadius: 21,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  word: { fontSize: 15.5, lineHeight: 21, fontWeight: '600' },
})
