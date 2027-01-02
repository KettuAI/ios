import { useNavigation } from '@react-navigation/native'
import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { homeOf } from '@/core/home'
import { useLists } from '@/core/net/lists'
import { Small } from '@/design/Group'
import { GlassSource } from '@/design/Glass'
import { Dots, T } from '@/design/parts'
import { Shade } from '@/design/Shade'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { useEdges } from './place'
import { Head, Top, type TopAction } from './Top'

/** A title and, under it, what it is of. */
export function Titles({ title, sub }: { title: string; sub?: ReactNode }) {
  const t = useTheme()
  return (
    <>
      <T lines={1} style={{ fontSize: 17, lineHeight: 22, fontWeight: '600', color: t.ink }}>
        {title}
      </T>
      {typeof sub === 'string' ? (
        <T lines={1} style={{ fontSize: 13, lineHeight: 17, color: t.ink2 }}>
          {sub}
        </T>
      ) : (
        sub && <View style={styles.sub}>{sub}</View>
      )}
    </>
  )
}

/** How many sessions wait for the user, for the way back to them. */
export const useWaiting = () => useLists((all) => homeOf(all).asks.length)

/** A page over the three at the root: its bar, and what scrolls under it. */
export function Page({
  title,
  sub,
  right,
  waiting,
  ground = 'page',
  foot,
  fixed,
  children,
}: {
  /** Empty where the page begins with its name. */
  title: string
  sub?: ReactNode
  right?: TopAction[]
  /** Says on the way back how much waits there. */
  waiting?: boolean
  ground?: 'bg' | 'page'
  /** What the page is there to do, at its bottom. */
  foot?: ReactNode
  /** What is in it scrolls by itself. */
  fixed?: boolean
  children: ReactNode
}) {
  const t = useTheme()
  const navigation = useNavigation()
  const { top } = useEdges()
  const { bottom } = useSafeAreaInsets()
  const count = useWaiting()
  return (
    <View style={{ flex: 1, backgroundColor: t[ground] }}>
      <GlassSource>
        {fixed ? (
          children
        ) : (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow: 1,
              paddingTop: top,
              paddingBottom: bottom + (foot ? 84 : 20),
            }}
          >
            {children}
          </ScrollView>
        )}
        <Head ground={ground} />
      </GlassSource>
      <Top
        left={[
          {
            icon: 'back',
            name: 'Back',
            count: waiting ? count : 0,
            onPress: () => navigation.goBack(),
          },
        ]}
        title={title ? <Titles title={title} sub={sub} /> : undefined}
        right={right}
      />
      {foot && (
        <View
          pointerEvents="box-none"
          style={[styles.foot, { paddingBottom: Math.max(bottom, 16) }]}
        >
          <Shade
            image={`linear-gradient(${t[ground]}00, ${t[ground]} 40px)`}
            style={StyleSheet.absoluteFill}
          />
          {foot}
        </View>
      )}
    </View>
  )
}

/** In place of a list: still being read, not to be had, or with nothing in it. */
export function Nothing({
  state,
  words,
  again,
}: {
  state: 'reading' | 'failed' | 'empty'
  words?: string
  again?: () => void
}) {
  const t = useTheme()
  return (
    <View style={styles.nothing}>
      {state === 'reading' ? (
        <Dots size={22} />
      ) : (
        <T style={{ fontSize: 15, lineHeight: 22, textAlign: 'center', color: t.ink2 }}>{words}</T>
      )}
      {state === 'failed' && again && <Small name={say('Try again')} onPress={again} />}
    </View>
  )
}

const styles = StyleSheet.create({
  sub: { maxWidth: '100%', height: 17, gap: 5, flexDirection: 'row', alignItems: 'center' },
  foot: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: 10,
    paddingTop: 24,
    paddingHorizontal: 16,
    flexDirection: 'row',
  },
  nothing: {
    flex: 1,
    minHeight: 260,
    gap: 14,
    paddingHorizontal: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
