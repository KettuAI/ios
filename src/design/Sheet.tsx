import { Component, createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import {
  BackHandler,
  Keyboard,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller'
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'
import { create } from 'zustand'
import { t as say } from '@/i18n'
import { Icon } from './Icon'
import { Press, T } from './parts'
import { EASE, useTheme } from './theme'
import { failed } from './Toast'

type Draw = (close: () => void) => ReactNode
interface Kind {
  /** What is in it scrolls, so only its head can be pulled down. */
  scrolls?: boolean
  /** It draws up to its own edges, and is this high above the system's strip at the bottom. */
  bare?: number
}
interface Open extends Kind {
  id: number
  draw: Draw
}
const useSheets = create<{ open: Open[] }>(() => ({ open: [] }))
let count = 0
/** Brings a drawer up from the bottom, drawn by the app itself so it is the same on the three systems. */
export function showSheet(draw: Draw, kind: Kind = {}): void {
  Keyboard.dismiss()
  useSheets.setState(({ open }) => ({ open: [...open, { ...kind, id: ++count, draw }] }))
}
const drop = (id: number) =>
  useSheets.setState(({ open }) => ({ open: open.filter((s) => s.id !== id) }))

/** The pull that puts a drawer away; a gesture holds on to one view, so each asks for its own. */
const Pull = createContext<(() => ReturnType<typeof Gesture.Pan>) | null>(null)
/** The part of a drawer that can be pulled, where the rest of it scrolls. */
export function Handle({ children }: { children: ReactNode }) {
  const make = useContext(Pull)
  return make ? (
    <GestureDetector gesture={make()}>
      <View>{children}</View>
    </GestureDetector>
  ) : (
    children
  )
}

/** A drawer that breaks goes, and says why. */
class Safe extends Component<{ gone: () => void; children: ReactNode }, { broken: boolean }> {
  override state = { broken: false }
  static getDerivedStateFromError = () => ({ broken: true })
  override componentDidCatch(error: Error) {
    failed(say('This did not open'))(error)
    this.props.gone()
  }
  override render = () => !this.state.broken && this.props.children
}

const move = { duration: 380, easing: Easing.bezier(...EASE) }
function One({ id, draw, scrolls, bare }: Open) {
  const t = useTheme()
  const { top, bottom } = useSafeAreaInsets()
  const { height: screen } = useWindowDimensions()
  /** Its height, which may change while it is open; nothing is drawn anew for that. */
  const tall = useSharedValue(0)
  /** How much of it is below the screen: all at first. */
  const down = useSharedValue(10_000)
  const gone = () => drop(id)
  const close = () => {
    down.value = withTiming(tall.value || 800, { ...move, duration: 260 }, (done) => {
      if (done) scheduleOnRN(gone)
    })
  }
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close()
      return true
    })
    return () => back.remove()
  })
  const drag = () =>
    Gesture.Pan()
      .activeOffsetY(8)
      .failOffsetY(-8)
      .failOffsetX([-16, 16])
      .onUpdate((e) => {
        down.value = Math.max(0, e.translationY)
      })
      .onEnd((e) => {
        if (e.velocityY > 700 || e.translationY > tall.value * 0.35) scheduleOnRN(close)
        else down.value = withTiming(0, move)
      })
  // It stands on the keyboard, which takes the place of the system's strip below it.
  const { height: keys } = useReanimatedKeyboardAnimation()
  const strip = scrolls || bare !== undefined ? 0 : Math.max(bottom - 6, 0)
  const slides = useAnimatedStyle(() => {
    // A tall one goes up as far as there is room, and the keyboard covers its end.
    const room = screen - tall.value - top - 8
    const lift = Math.max(Math.min(-keys.value - strip, room), 0)
    return { transform: [{ translateY: down.value - lift }] }
  })
  const dims = useAnimatedStyle(() => ({
    opacity: tall.value ? interpolate(down.value, [0, tall.value], [1, 0], 'clamp') : 0,
  }))
  const body =
    bare !== undefined ? (
      <View style={{ height: bare + bottom }}>
        {draw(close)}
        <View pointerEvents="none" style={[styles.over, { backgroundColor: t.ink }]} />
      </View>
    ) : (
      <>
        <Handle>
          <View style={[styles.grip, { backgroundColor: t.line2 }]} />
        </Handle>
        {draw(close)}
      </>
    )
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: t.dim }, dims]}>
        <Pressable
          accessibilityLabel={say('Close')}
          onPress={close}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        onLayout={(e) => {
          const { height } = e.nativeEvent.layout
          if (!tall.value) {
            down.value = height
            down.value = withTiming(0, move)
          }
          tall.value = height
        }}
        style={[
          styles.sheet,
          { backgroundColor: t.sheet },
          bare === undefined
            ? { paddingTop: 10, paddingBottom: scrolls ? 0 : Math.max(bottom + 6, 20) }
            : styles.bare,
          slides,
        ]}
      >
        {scrolls || bare !== undefined ? (
          <Pull value={drag}>{body}</Pull>
        ) : (
          <GestureDetector gesture={drag()}>
            <View>{body}</View>
          </GestureDetector>
        )}
      </Animated.View>
    </View>
  )
}

/** Where drawers are drawn: once, over everything else. */
export function Sheets() {
  const open = useSheets((s) => s.open)
  return open.map((s) => (
    <Safe key={s.id} gone={() => drop(s.id)}>
      <One {...s} />
    </Safe>
  ))
}

export function SheetHead({
  title,
  beside,
  back,
  close,
}: {
  title: string
  beside?: ReactNode
  /** To what the drawer showed before. */
  back?: () => void
  close: () => void
}) {
  const t = useTheme()
  return (
    <Handle>
      <View style={styles.head}>
        {back && (
          <Press
            hitSlop={12}
            accessibilityLabel={say('Back')}
            onPress={back}
            style={{ marginLeft: -6, marginRight: 4 }}
          >
            <Icon name="chevron-left" size={21} color={t.ink2} />
          </Press>
        )}
        <T
          lines={1}
          style={{ flexShrink: 1, fontSize: 17, lineHeight: 24, fontWeight: '600', color: t.ink }}
        >
          {title}
        </T>
        <View style={{ flex: 1 }}>{beside}</View>
        <Press
          accessibilityLabel={say('Close')}
          onPress={close}
          style={[styles.close, { backgroundColor: t.sub }]}
        >
          <Icon name="close" size={20} color={t.ink} />
        </Press>
      </View>
    </Handle>
  )
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '90%',
    borderTopLeftRadius: 34,
    borderTopRightRadius: 34,
    borderCurve: 'continuous',
  },
  bare: { borderTopLeftRadius: 38, borderTopRightRadius: 38, overflow: 'hidden' },
  over: {
    position: 'absolute',
    top: 5,
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 3,
    opacity: 0.22,
  },
  grip: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, marginBottom: 8 },
  head: {
    gap: 10,
    paddingLeft: 22,
    paddingRight: 16,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
