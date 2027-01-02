import { useEffect, type ReactNode } from 'react'
import { BackHandler, StyleSheet } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { makeMutable, useAnimatedStyle, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { create } from 'zustand'

/** How far the side panel is out, from 0 to 1. This one number moves the page, its blur and the panel. */
export const out = makeMutable(0)
/** `open` while it is out or on its way; `live` from the first touch until it has gone. */
export const usePull = create(() => ({ open: false, live: false }))

const settle = {
  duration: 420,
  easing: (k: number) => {
    'worklet'
    return 1 - (1 - k) ** 3.2
  },
}
const show = () => usePull.setState({ live: true })
const gone = () => {
  if (!usePull.getState().open) usePull.setState({ live: false })
}
const settled = (open: boolean) => usePull.setState(open ? { open, live: true } : { open })
const moveTo = (open: boolean) => {
  'worklet'
  out.value = withTiming(open ? 1 : 0, settle, (done) => {
    if (done && !open) scheduleOnRN(gone)
  })
}
export function pull(open: boolean): void {
  settled(open)
  moveTo(open)
}

/** How far a finger goes for the whole way. */
const WAY = 300
const clamp = (v: number) => {
  'worklet'
  return Math.max(0, Math.min(1, v))
}
const release = (fast: number) => {
  'worklet'
  const open = Math.abs(fast) > 500 ? fast > 0 : out.value > 0.5
  scheduleOnRN(settled, open)
  moveTo(open)
}

/** The page under the panel. A drag to the right brings the panel out; on a page with a way back, the edge stays the system's. */
export function Pulled({
  reach,
  deep,
  children,
}: {
  reach: boolean
  deep: boolean
  children: ReactNode
}) {
  const drag = Gesture.Pan()
    .enabled(reach)
    .maxPointers(1)
    .activeOffsetX(14)
    .failOffsetX(-14)
    .failOffsetY([-12, 12])
    .hitSlop(deep ? { left: -28 } : {})
    .onStart(() => {
      scheduleOnRN(show)
    })
    .onUpdate((e) => {
      out.value = clamp((e.translationX - 14) / WAY)
    })
    .onEnd((e) => release(e.velocityX))
    .onFinalize((_, good) => {
      if (!good && out.value > 0 && out.value < 1) release(0)
    })
  const moves = useAnimatedStyle(() => ({ transform: [{ translateX: out.value * 26 }] }))
  return (
    <GestureDetector gesture={drag}>
      <Animated.View style={[styles.page, moves]}>{children}</Animated.View>
    </GestureDetector>
  )
}

/** Over the panel: a drag to the left puts it away, as the system's way back does. */
export function Push({ children }: { children: ReactNode }) {
  const open = usePull((s) => s.open)
  useEffect(() => {
    if (!open) return
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      pull(false)
      return true
    })
    return () => back.remove()
  }, [open])
  const drag = Gesture.Pan()
    .enabled(open)
    .maxPointers(1)
    .activeOffsetX(-14)
    .failOffsetX(14)
    .failOffsetY([-12, 12])
    .onUpdate((e) => {
      out.value = clamp(1 + (e.translationX + 14) / WAY)
    })
    .onEnd((e) => release(e.velocityX))
    .onFinalize((_, good) => {
      if (!good && out.value > 0 && out.value < 1) release(0)
    })
  return (
    <GestureDetector gesture={drag}>
      <Animated.View pointerEvents={open ? 'auto' : 'none'} style={StyleSheet.absoluteFill}>
        {children}
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({ page: { flex: 1 } })
