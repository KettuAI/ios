import { useEffect, useState, type ReactNode } from 'react'
import { BackHandler, Keyboard, Pressable, StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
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

type Draw = (close: () => void) => ReactNode
const useSheets = create<{ open: { id: number; draw: Draw }[] }>(() => ({ open: [] }))
let count = 0
/** Brings a drawer up from the bottom, drawn by the app itself so it is the same on the three systems. */
export function showSheet(draw: Draw): void {
  Keyboard.dismiss()
  useSheets.setState(({ open }) => ({ open: [...open, { id: ++count, draw }] }))
}
const drop = (id: number) =>
  useSheets.setState(({ open }) => ({ open: open.filter((s) => s.id !== id) }))

const move = { duration: 380, easing: Easing.bezier(...EASE) }
function One({ id, draw }: { id: number; draw: Draw }) {
  const t = useTheme()
  const { bottom } = useSafeAreaInsets()
  const [tall, setTall] = useState(0)
  /** How much of it is below the screen: all at first. */
  const down = useSharedValue(10_000)
  const gone = () => drop(id)
  const close = () => {
    down.value = withTiming(tall || 800, { ...move, duration: 260 }, (done) => {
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
  const drag = Gesture.Pan()
    .activeOffsetY(8)
    .failOffsetY(-8)
    .failOffsetX([-16, 16])
    .onUpdate((e) => {
      down.value = Math.max(0, e.translationY)
    })
    .onEnd((e) => {
      if (e.velocityY > 700 || e.translationY > tall * 0.35) scheduleOnRN(close)
      else down.value = withTiming(0, move)
    })
  const slides = useAnimatedStyle(() => ({ transform: [{ translateY: down.value }] }))
  const dims = useAnimatedStyle(() => ({
    opacity: tall ? interpolate(down.value, [0, tall], [1, 0], 'clamp') : 0,
  }))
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
          if (!tall) {
            down.value = height
            down.value = withTiming(0, move)
          }
          setTall(height)
        }}
        style={[
          styles.sheet,
          { backgroundColor: t.sheet, paddingBottom: Math.max(bottom + 6, 20) },
          slides,
        ]}
      >
        <GestureDetector gesture={drag}>
          <View>
            <View style={[styles.grip, { backgroundColor: t.line2 }]} />
            {draw(close)}
          </View>
        </GestureDetector>
      </Animated.View>
    </View>
  )
}

/** Where drawers are drawn: once, over everything else. */
export function Sheets() {
  const open = useSheets((s) => s.open)
  return open.map((s) => <One key={s.id} {...s} />)
}

export function SheetHead({ title, close }: { title: string; close: () => void }) {
  const t = useTheme()
  return (
    <View style={styles.head}>
      <T
        lines={1}
        style={{ flex: 1, fontSize: 17, lineHeight: 24, fontWeight: '600', color: t.ink }}
      >
        {title}
      </T>
      <Press
        accessibilityLabel={say('Close')}
        onPress={close}
        style={[styles.close, { backgroundColor: t.sub }]}
      >
        <Icon name="close" size={20} color={t.ink} />
      </Press>
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '88%',
    paddingTop: 10,
    borderTopLeftRadius: 34,
    borderTopRightRadius: 34,
    borderCurve: 'continuous',
  },
  grip: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, marginBottom: 8 },
  head: {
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
