import { Image } from 'expo-image'
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type Ref,
} from 'react'
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller'
import Animated, { useAnimatedStyle } from 'react-native-reanimated'
import type { ConfigOption } from '@shared/config-option'
import type { SlashCommand, UserContent } from '@shared/thread'
import { draftOf, keepDraft } from '@/core/drafts'
import { upload, type Picked } from '@/core/pictures'
import { levelOf } from '@/core/models'
import { chosen } from '@/core/options'
import { refsOf, textOf } from '@/core/rows'
import { Glass } from '@/design/Glass'
import { Icon } from '@/design/Icon'
import { Up } from '@/design/Meters'
import { AgentMark, Press, RowPress, T, thump, tick } from '@/design/parts'
import { plain, useTheme } from '@/design/theme'
import { t as say } from '@/i18n'

export interface BoxHandle {
  /** Puts a message back to be written on, such as one taken out of the queue. */
  write: (content: UserContent[]) => void
}

/**
 * The message box: a card in a glass tray. In the card the line to write in, and under it plus, permission,
 * model and the round button; the tray's own row names the place and what has been used, and folds away
 * while the keyboard is up. What is being written stays in here, so a key press draws nothing but this.
 */
export function Box({
  ref,
  hostId,
  agentId,
  running,
  options,
  commands,
  hint,
  draft,
  row,
  autoFocus,
  onSend,
  onStop,
  onPlus,
  onMode,
  onModel,
  onTyping,
}: {
  ref?: Ref<BoxHandle>
  hostId: string
  agentId: string
  running: boolean
  options: ConfigOption[]
  commands?: SlashCommand[]
  hint?: string
  /** The name its text is kept under while the page is away. */
  draft?: string
  row?: ReactNode
  autoFocus?: boolean
  onSend: (content: UserContent[]) => Promise<void>
  onStop?: () => void
  onPlus: (add: (pictures: Picked[]) => void) => void
  onMode: () => void
  onModel: () => void
  /** The field got the cursor or lost it; `written` when something is in it. */
  onTyping?: (typing: boolean, written: boolean) => void
}) {
  const t = useTheme()
  const input = useRef<ComponentRef<typeof TextInput>>(null)
  const [text, setText] = useState(() => (draft ? draftOf(draft) : ''))
  const [pictures, setPictures] = useState<Picked[]>([])
  const [kept, setKept] = useState<UserContent[]>([])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const written = text.trim().length > 0 || pictures.length > 0 || kept.length > 0
  const mode = options.find((o) => o.category === 'mode')
  const model = options.find((o) => o.category === 'model')
  const level = levelOf(options)
  const { progress } = useReanimatedKeyboardAnimation()
  const folds = useAnimatedStyle(() => ({
    height: 34 - progress.value * 29,
    opacity: 1 - progress.value,
  }))

  useEffect(() => {
    if (draft) keepDraft(draft, text)
  }, [draft, text])

  useImperativeHandle(ref, () => ({
    write: (content) => {
      setText(textOf(content))
      setKept(content.filter((c) => c.type !== 'text'))
      input.current?.focus()
    },
  }))
  const send = async () => {
    const was = { text, pictures, kept }
    thump()
    setText('')
    setPictures([])
    setKept([])
    setFailed(null)
    setBusy(true)
    try {
      const sent = await Promise.all(was.pictures.map((p, i) => upload(hostId, p, i + 1)))
      await onSend([
        ...was.kept,
        ...sent,
        ...(was.text.trim() ? [{ type: 'text' as const, text: was.text.trim() }] : []),
      ])
    } catch (error) {
      // What was written is never lost: it is back in the field.
      setText((now) => now || was.text)
      setPictures((now) => (now.length ? now : was.pictures))
      setKept((now) => (now.length ? now : was.kept))
      setFailed((error as Error).message ?? String(error))
    } finally {
      setBusy(false)
    }
  }
  const typed = /^\/(\S*)$/.exec(text)
  const found = typed
    ? (commands ?? [])
        .filter((c) => c.name.toLowerCase().includes(typed[1]!.toLowerCase()))
        .slice(0, 30)
    : []

  return (
    <>
      {found.length > 0 && (
        <Glass style={styles.commands}>
          <ScrollView keyboardShouldPersistTaps="always" style={{ maxHeight: 230 }}>
            {found.map((c) => (
              <RowPress
                key={c.name}
                style={styles.command}
                onPress={() => {
                  setText(`/${c.name} `)
                  input.current?.focus()
                }}
              >
                <T style={{ fontSize: 15, fontWeight: '500', color: t.ink }}>/{c.name}</T>
                <T lines={1} style={{ flex: 1, fontSize: 13.5, color: t.ink3 }}>
                  {c.description}
                </T>
              </RowPress>
            ))}
          </ScrollView>
        </Glass>
      )}
      <Glass style={styles.tray}>
        <Pressable
          accessible={false}
          onPress={() => input.current?.focus()}
          style={[
            styles.card,
            {
              backgroundColor: t.box,
              borderColor: t.line,
              boxShadow: '0 2px 6px rgba(0,0,0,0.07)',
            },
          ]}
        >
          {failed && (
            <T lines={2} style={[styles.failed, { color: t.badInk }]}>
              {say('Not sent: {why}', { why: failed })}
            </T>
          )}
          {(pictures.length > 0 || refsOf(kept).length > 0) && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="always"
              style={styles.pictures}
              contentContainerStyle={{ gap: 10, paddingTop: 7, paddingRight: 8 }}
            >
              {pictures.map((p) => (
                <View key={p.uri}>
                  <Image
                    source={{ uri: p.uri }}
                    style={[styles.picture, { borderColor: t.line2 }]}
                  />
                  <Press
                    hitSlop={8}
                    accessibilityLabel={say('Remove')}
                    onPress={() => setPictures(pictures.filter((x) => x !== p))}
                    style={[styles.off, { backgroundColor: t.ink, borderColor: t.box }]}
                  >
                    <Icon name="close" size={11} color={t.bg} />
                  </Press>
                </View>
              ))}
              {refsOf(kept).length > 0 && (
                <Press
                  accessibilityLabel={say('Remove')}
                  onPress={() => setKept([])}
                  style={[styles.keptChip, { backgroundColor: t.sub }]}
                >
                  <Icon name="image" size={15} color={t.ink2} />
                  <T style={{ fontSize: 13, color: t.ink2 }}>{refsOf(kept).length}</T>
                  <Icon name="close" size={12} color={t.ink3} />
                </Press>
              )}
            </ScrollView>
          )}
          <TextInput
            ref={input}
            value={text}
            onChangeText={setText}
            onFocus={() => onTyping?.(true, written)}
            onBlur={() => onTyping?.(false, written)}
            multiline
            autoFocus={autoFocus}
            placeholder={running ? say('Queue a message') : (hint ?? say('Reply'))}
            placeholderTextColor={t.faint}
            selectionColor={t.blue}
            style={[styles.input, plain, { color: t.ink }]}
          />
          <View style={styles.controls}>
            <Press
              accessibilityLabel={say('Add pictures and files')}
              onPress={() => {
                tick()
                onPlus((more) => setPictures((now) => [...now, ...more].slice(0, 6)))
              }}
              style={styles.round}
            >
              <Icon name="plus" size={20} color={t.muted} />
            </Press>
            {mode && (
              <Press
                onPress={() => {
                  tick()
                  onMode()
                }}
                style={styles.mode}
              >
                <Icon name="shield" size={17} color={t.ink} />
                <T lines={1} style={{ flexShrink: 1, fontSize: 15, color: t.ink }}>
                  {chosen(mode) ?? mode.name}
                </T>
              </Press>
            )}
            <View style={{ flex: 1 }} />
            {model && (
              <Press
                onPress={() => {
                  tick()
                  onModel()
                }}
                hold={styles.gives}
                style={styles.model}
              >
                <View style={styles.names}>
                  <View style={styles.name}>
                    <AgentMark agentId={agentId} size={16} />
                    <T lines={1} style={[styles.word, { fontWeight: '500', color: t.ink }]}>
                      {chosen(model) ?? model.name}
                    </T>
                  </View>
                  {level && <T style={[styles.word, { color: t.muted }]}>{level}</T>}
                </View>
                <Icon name="chevron-down" size={14} color={t.quiet} />
              </Press>
            )}
            {running && onStop && (
              <Press
                dip={0.9}
                hitSlop={6}
                accessibilityLabel={say('Stop')}
                onPress={() => {
                  thump()
                  onStop()
                }}
                style={[styles.round, { backgroundColor: t.ink }]}
              >
                <View style={[styles.square, { backgroundColor: t.bg }]} />
              </Press>
            )}
            {(written || !running) && (
              <Press
                dip={0.9}
                hitSlop={6}
                disabled={!written || busy}
                accessibilityLabel={say('Send')}
                onPress={() => void send()}
                style={[styles.round, { backgroundColor: written && !busy ? t.sendBg : t.idle }]}
              >
                <Up size={18} color={written && !busy ? t.send : t.quiet} />
              </Press>
            )}
          </View>
        </Pressable>
        {row ? (
          <Animated.View style={[styles.row, folds]}>{row}</Animated.View>
        ) : (
          <View style={{ height: 5 }} />
        )}
      </Glass>
    </>
  )
}

const styles = StyleSheet.create({
  tray: {
    marginHorizontal: 8,
    paddingTop: 5,
    paddingHorizontal: 5,
    borderRadius: 30,
    borderCurve: 'continuous',
  },
  card: {
    paddingTop: 13,
    paddingHorizontal: 7,
    paddingBottom: 7,
    borderRadius: 25,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  failed: { marginHorizontal: 8, marginBottom: 6, fontSize: 13, lineHeight: 18 },
  pictures: { marginHorizontal: 8, marginTop: -7, marginBottom: 10 },
  picture: { width: 54, height: 72, borderRadius: 11, borderWidth: StyleSheet.hairlineWidth },
  off: {
    position: 'absolute',
    right: -8,
    top: -8,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keptChip: {
    height: 30,
    gap: 5,
    paddingHorizontal: 9,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    marginHorizontal: 8,
    padding: 0,
    minHeight: 39,
    maxHeight: 156,
    fontSize: 16,
    lineHeight: 19.5,
    textAlignVertical: 'top',
  },
  controls: { height: 34, marginTop: 10, gap: 6, flexDirection: 'row', alignItems: 'center' },
  round: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gives: { flexShrink: 1, minWidth: 0 },
  mode: {
    height: 34,
    maxWidth: 150,
    gap: 5,
    paddingHorizontal: 5,
    flexDirection: 'row',
    alignItems: 'center',
  },
  model: {
    height: 34,
    maxWidth: 190,
    gap: 6,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  /** Too narrow for both, the level wraps under the name and out of sight. */
  names: {
    flexShrink: 1,
    height: 34,
    columnGap: 4,
    overflow: 'hidden',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
  },
  name: { maxWidth: '100%', height: 34, gap: 6, flexDirection: 'row', alignItems: 'center' },
  word: { flexShrink: 1, fontSize: 14, lineHeight: 34 },
  square: { width: 11, height: 11, borderRadius: 3 },
  row: { overflow: 'hidden' },
  commands: {
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: 22,
    borderCurve: 'continuous',
    overflow: 'hidden',
    paddingVertical: 6,
  },
  command: {
    minHeight: 42,
    gap: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
})
