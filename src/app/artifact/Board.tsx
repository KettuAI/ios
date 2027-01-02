import type { Pin } from '@shared/artifact-runtime/page-messages'
import { useEffect, useMemo, useRef, useState } from 'react'
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { inOrder, type Board as Content } from '@/core/artifact/canvas'
import type { Version } from '@/core/artifact/files'
import { Glass } from '@/design/Glass'
import { Icon, type IconName } from '@/design/Icon'
import { Press, T, tick } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say, type Text } from '@/i18n'
import { Nothing } from '../Page'
import { useEdges } from '../place'
import { Web, type Pick } from './Web'

const GAP = 24
/** The page of a canvas that is looked at: its place among all, its name and its file. */
export interface Looked {
  number: number
  name: string
  path: string
}

/** A canvas, one page after the other: each as large as the screen has room, the next one in sight. */
export function Board({
  version,
  board,
  picks,
  pinsOf,
  onLook,
  onPick,
  onPin,
  share,
}: {
  version: Version
  board: Content
  picks?: boolean
  pinsOf: (path: string) => Pin[]
  onLook: (page: Looked) => void
  onPick: (pick: Pick) => void
  onPin: (n: number) => void
  share?: () => void
}) {
  const t = useTheme()
  const { top } = useEdges()
  const { bottom } = useSafeAreaInsets()
  const { width: screen, height: tall } = useWindowDimensions()
  const list = useRef<FlatList>(null)
  const sheets = board.doc.canvases.filter((c) => board.doc.pages.some((p) => p.canvas === c.id))
  const [asked, setAsked] = useState<string>()
  const sheet = sheets.find((s) => s.id === asked) ?? sheets[0]
  const pages = useMemo(
    () => inOrder(board.doc.pages.filter((p) => p.canvas === sheet?.id)),
    [board, sheet?.id],
  )
  const [at, setAt] = useState(0)
  const now = Math.min(at, pages.length - 1)
  const looked = pages[now]
  useEffect(() => {
    if (looked) onLook({ number: now + 1, name: looked.name, path: looked.file })
  }, [looked?.file, now])
  const width = Math.min(screen - 102, 560)
  const step = width + GAP
  const room = tall - top - bottom - 90 - 54 - (sheets.length > 1 ? 44 : 0)
  const go = (to: number) => {
    tick()
    list.current?.scrollToOffset({ offset: to * step, animated: true })
    setAt(to)
  }
  if (!looked) return <Nothing state="empty" words={say('This canvas has no pages yet')} />
  const button = (icon: IconName, name: Text, off: boolean, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={say(name)}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { opacity: off ? 0.3 : pressed ? 0.5 : 1 }]}
    >
      <Icon name={icon} size={20} color={t.ink} />
    </Pressable>
  )
  return (
    <View style={{ flex: 1, backgroundColor: t.page }}>
      {sheets.length > 1 && (
        <View style={[styles.sheets, { top: top + 2 }]}>
          <FlatList
            horizontal
            data={sheets}
            keyExtractor={(s) => s.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
            renderItem={({ item }) => (
              <Press
                onPress={() => {
                  tick()
                  setAsked(item.id)
                  setAt(0)
                }}
                style={[
                  styles.sheet,
                  {
                    backgroundColor: item === sheet ? t.blueBg : t.card,
                    borderColor: item === sheet ? 'transparent' : t.line,
                  },
                ]}
              >
                <T
                  style={{
                    fontSize: 14.5,
                    lineHeight: 20,
                    fontWeight: '500',
                    color: item === sheet ? t.blue : t.ink2,
                  }}
                >
                  {item.name}
                </T>
              </Press>
            )}
          />
        </View>
      )}
      <FlatList
        ref={list}
        key={sheet?.id}
        horizontal
        data={pages}
        keyExtractor={(p) => p.id}
        snapToInterval={step}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        // A page is a web page of its own, so only the ones in sight are there.
        initialNumToRender={2}
        maxToRenderPerBatch={1}
        windowSize={3}
        getItemLayout={(_, index) => ({ length: step, offset: step * index, index })}
        onMomentumScrollEnd={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / step))}
        contentContainerStyle={{
          paddingHorizontal: (screen - width) / 2 - GAP / 2,
          paddingTop: top + (sheets.length > 1 ? 46 : 0),
          paddingBottom: bottom + 74,
        }}
        renderItem={({ item, index }) => {
          const high = Math.min((width * item.height) / item.width, room)
          // One far taller than the screen scrolls inside of its frame.
          return (
            <View style={{ width: step, paddingHorizontal: GAP / 2, justifyContent: 'center' }}>
              <T lines={1} style={[styles.name, { color: t.ink2 }]}>
                {item.name}
              </T>
              <View
                style={[
                  styles.frame,
                  {
                    height: high,
                    backgroundColor: t.card,
                    borderColor: t.line2,
                    borderRadius: item.width < 600 ? 26 : 12,
                  },
                ]}
              >
                <View
                  style={{
                    flex: 1,
                    overflow: 'hidden',
                    borderRadius: item.width < 600 ? 26 : 12,
                  }}
                >
                  <Web
                    version={version}
                    path={item.file}
                    html={board.cut?.get(item.file)}
                    width={item.width}
                    picks={picks}
                    still={index !== now}
                    pins={pinsOf(item.file)}
                    onPick={onPick}
                    onPin={onPin}
                  />
                </View>
              </View>
            </View>
          )
        }}
      />
      <View pointerEvents="box-none" style={[styles.foot, { bottom: Math.max(bottom, 12) }]}>
        <Glass over style={styles.pill}>
          {button('chevron-left', 'Page before', now === 0, () => go(now - 1))}
          <T style={[styles.count, { color: t.ink }]}>
            <T style={{ fontWeight: '600' }}>{now + 1}</T>
            {` / ${pages.length}`}
          </T>
          {button('chevron-right', 'Next page', now === pages.length - 1, () => go(now + 1))}
          {share && (
            <>
              <View style={[styles.rule, { backgroundColor: t.line2 }]} />
              {button('share', 'Share', false, share)}
            </>
          )}
        </Glass>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  sheets: { position: 'absolute', left: 0, right: 0, zIndex: 1 },
  sheet: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  name: { marginLeft: 6, marginBottom: 7, fontSize: 13, lineHeight: 18 },
  frame: {
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 8px 30px rgba(0,0,0,0.07)',
  },
  foot: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: {
    height: 50,
    paddingHorizontal: 5,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
  },
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  count: {
    minWidth: 44,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  rule: { width: StyleSheet.hairlineWidth, height: 20, marginHorizontal: 4 },
})
