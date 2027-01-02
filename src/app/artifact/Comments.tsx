import type { CommentAnchor, CommentThread } from '@shared/artifact-comments'
import { useState } from 'react'
import { ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { handed, unsent, type Artifact } from '@/core/artifact/lists'
import { ask, useRead } from '@/core/net/ask'
import { useLists } from '@/core/net/lists'
import { queueMessage } from '@/core/net/threads'
import { Icon, type IconName } from '@/design/Icon'
import { AgentMark, Big, Dots, Press, T, thump } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { plain, useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say, type Text } from '@/i18n'
import { when } from '@/i18n/time'
import { navigation } from '../nav'
import { showMenu } from '../session/pickers'

/** The open comments stand first, each under the number its pin on the page has. */
export const numbered = (threads: CommentThread[] = []) => {
  const from = (thread: CommentThread) => thread.comments[0]?.createdAt ?? 0
  const all = [...threads].sort((a, b) => from(a) - from(b))
  return [...all.filter((th) => !th.resolvedAt), ...all.filter((th) => th.resolvedAt)]
}

/** A few lines to write, about what was pointed at. */
export const write = (title: string, about: string, done: (text: string) => void) =>
  showSheet((close) => <Write {...{ title, about, done, close }} />)
function Write({
  title,
  about,
  done,
  close,
}: {
  title: string
  about: string
  done: (text: string) => void
  close: () => void
}) {
  const t = useTheme()
  const [text, setText] = useState('')
  return (
    <>
      <SheetHead title={title} close={close} />
      {!!about && (
        <View style={[styles.about, { borderColor: t.line2 }]}>
          <T lines={2} style={{ fontSize: 14, lineHeight: 20, color: t.ink2 }}>
            {about}
          </T>
        </View>
      )}
      <TextInput
        autoFocus
        multiline
        value={text}
        onChangeText={setText}
        placeholder={say('What should change?')}
        placeholderTextColor={t.ink3}
        selectionColor={t.blue}
        style={[styles.field, plain, { color: t.ink, backgroundColor: t.sub }]}
      />
      <View style={styles.foot}>
        <Big
          fill
          main
          off={!text.trim()}
          name={say('Done')}
          onPress={() => {
            close()
            done(text.trim())
          }}
        />
      </View>
    </>
  )
}

/** What was said about an artifact, and the way to an agent that changes it. */
export const showComments = (artifact: Artifact, point?: () => void, anchor?: CommentAnchor) =>
  showSheet((close) => <Comments {...{ artifact, point, anchor, close }} />, { scrolls: true })
function Comments({
  artifact,
  point,
  anchor,
  close,
}: {
  artifact: Artifact
  /** Lets the user point at something on the page; not where there is no page to point at. */
  point?: () => void
  /** What a comment is about when nothing is pointed at. */
  anchor?: CommentAnchor
  close: () => void
}) {
  const t = useTheme()
  const { height } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  const { hostId, id } = artifact
  const {
    data,
    failed: why,
    again,
  } = useRead(hostId, 'artifacts.comments', { id }, ['artifacts.comments', 'artifacts.version'])
  const sessions = useLists((s) => s[hostId]?.sessions)
  const { data: versions } = useRead(hostId, 'artifacts.versions', { id })
  const [done, setDone] = useState(false)
  const all = numbered(data)
  const closed = all.filter((thread) => thread.resolvedAt).length
  const shown = done ? all : all.slice(0, all.length - closed)
  const waiting = unsent(all)
  const act = (asked: Promise<unknown>) =>
    void asked.then(again, failed(say('The comment did not arrive')))

  const writers = [
    ...artifact.editing,
    ...[...(versions ?? [])].sort((a, b) => b.version - a.version).map((v) => v.author),
    artifact.sessionId,
  ]
  const targets = [...new Set(writers)].flatMap((to) => {
    const session = to && sessions?.[to]
    return session ? [session] : []
  })
  const send = (sessionId: string) => {
    close()
    queueMessage(hostId, sessionId, [{ type: 'text', text: handed(artifact, waiting) }])
      .then(() =>
        ask(hostId, 'artifacts.markSent', { id, threadIds: waiting.map((w) => w.id), sessionId }),
      )
      .then(
        () => {
          thump()
          toast(say('Sent. The artifact changes here as it is done'))
        },
        failed(say('The comments were not sent')),
      )
  }
  const give = () => {
    if (targets.length === 1) return send(targets[0]!.id)
    close()
    setTimeout(() => {
      if (!targets.length)
        return navigation.navigate('New', {
          hostId,
          project: artifact.scratch ? null : artifact.project,
          text: handed(artifact, waiting),
        })
      showMenu(say('Send to'), [
        targets.slice(0, 6).map((session) => ({
          icon: 'bubble-chat',
          name: session.title ?? say('New session'),
          onPress: () => send(session.id),
        })),
      ])
    }, 300)
  }
  const small = (icon: IconName, name: Text, onPress: () => void) => (
    <Press hitSlop={6} onPress={onPress} style={styles.act}>
      <Icon name={icon} size={15} color={t.ink2} />
      <T style={{ fontSize: 14, lineHeight: 20, color: t.ink2 }}>{say(name)}</T>
    </Press>
  )
  return (
    <>
      <SheetHead
        title={say('Comments')}
        beside={
          closed > 0 && (
            <Press hitSlop={8} onPress={() => setDone(!done)}>
              <T style={{ fontSize: 14, lineHeight: 20, color: t.blue }}>
                {done ? say('Hide resolved') : say('{n} resolved', { n: closed })}
              </T>
            </Press>
          )
        }
        close={close}
      />
      <ScrollView style={{ maxHeight: height * 0.5 }} showsVerticalScrollIndicator={false}>
        {!data && !why && (
          <View style={styles.none}>
            <Dots size={20} />
          </View>
        )}
        {(why || (data && shown.length === 0)) && (
          <T style={[styles.none, { fontSize: 15, lineHeight: 22, color: t.ink2 }]}>
            {why ?? say('Nothing was said yet. What you write here goes to the agent.')}
          </T>
        )}
        {shown.map((thread, i) => {
          const over = !!thread.resolvedAt
          const where = thread.anchor.page?.name
          return (
            <View key={thread.id} style={[styles.thread, over && { opacity: 0.55 }]}>
              <View style={[styles.pin, { backgroundColor: over ? t.ink3 : t.on }]}>
                <T style={{ fontSize: 13, lineHeight: 18, fontWeight: '600', color: '#ffffff' }}>
                  {i + 1}
                </T>
              </View>
              <View style={{ flex: 1, gap: 8 }}>
                {thread.comments.map((comment, j) => {
                  const by = comment.author.session ? sessions?.[comment.author.session] : undefined
                  return (
                    <View
                      key={comment.n}
                      style={j > 0 && [styles.answer, { borderColor: t.line2 }]}
                    >
                      <View style={styles.who}>
                        {by && <AgentMark agentId={by.agentId} size={15} />}
                        <T
                          style={{ fontSize: 15, lineHeight: 21, fontWeight: '600', color: t.ink }}
                        >
                          {comment.author.session ? say('Agent') : say('You')}
                        </T>
                        <T
                          lines={1}
                          style={{ flex: 1, fontSize: 13, lineHeight: 18, color: t.ink3 }}
                        >
                          {[when(comment.createdAt), !j && where].filter(Boolean).join(' · ')}
                        </T>
                      </View>
                      <T selectable style={{ fontSize: 16, lineHeight: 23, color: t.ink }}>
                        {comment.body}
                      </T>
                    </View>
                  )
                })}
                <View style={styles.acts}>
                  {small(over ? 'undo-02' : 'check', over ? 'Open again' : 'Resolve', () =>
                    act(
                      ask(hostId, 'artifacts.resolve', {
                        id,
                        threadId: thread.id,
                        resolved: !over,
                      }),
                    ),
                  )}
                  {!over &&
                    small('message', 'Reply', () =>
                      write(say('Reply'), thread.comments.at(-1)?.body ?? '', (body) =>
                        act(ask(hostId, 'artifacts.reply', { id, threadId: thread.id, body })),
                      ),
                    )}
                  {!over && !!thread.sentAt && (
                    <T style={{ fontSize: 13.5, lineHeight: 28, color: t.okInk }}>
                      {thread.changedAt ? say('Changed') : say('Sent')}
                    </T>
                  )}
                </View>
              </View>
            </View>
          )
        })}
      </ScrollView>
      <View style={[styles.foot, { paddingBottom: Math.max(bottom + 6, 20) }]}>
        <Big
          fill
          icon="plus"
          name={point ? say('Point at the page') : say('Write one')}
          onPress={() => {
            close()
            if (point) return point()
            if (anchor)
              setTimeout(
                () =>
                  write(say('Comment'), '', (body) =>
                    act(ask(hostId, 'artifacts.comment', { id, anchor, body })),
                  ),
                300,
              )
          }}
        />
        <Big
          fill
          main
          icon="arrow-up-02"
          off={!waiting.length}
          name={say('Have it changed')}
          onPress={give}
        />
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  none: { minHeight: 90, paddingHorizontal: 22, paddingVertical: 10 },
  thread: { gap: 12, paddingVertical: 10, paddingHorizontal: 20, flexDirection: 'row' },
  pin: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderBottomLeftRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  who: { gap: 7, flexDirection: 'row', alignItems: 'center' },
  answer: { paddingLeft: 12, borderLeftWidth: 2 },
  acts: { gap: 16, marginTop: -4, flexDirection: 'row', alignItems: 'center' },
  act: { height: 28, gap: 4, flexDirection: 'row', alignItems: 'center' },
  about: { marginHorizontal: 22, marginBottom: 12, paddingLeft: 12, borderLeftWidth: 2 },
  field: {
    minHeight: 92,
    maxHeight: 180,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingTop: 12,
    paddingBottom: 12,
    paddingHorizontal: 15,
    borderRadius: 18,
    fontSize: 16,
    lineHeight: 23,
    textAlignVertical: 'top',
  },
  foot: { gap: 10, paddingTop: 6, paddingHorizontal: 16, flexDirection: 'row' },
})
