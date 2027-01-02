import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

/** What is inside can be pinched larger and moved about. */
export function Zoomed({ children }: { children: ReactNode }) {
  const scale = useSharedValue(1)
  const x = useSharedValue(0)
  const y = useSharedValue(0)
  const from = useSharedValue({ scale: 1, x: 0, y: 0 })
  const back = () => {
    'worklet'
    scale.value = withTiming(1)
    x.value = withTiming(0)
    y.value = withTiming(0)
  }
  const start = () => {
    'worklet'
    from.value = { scale: scale.value, x: x.value, y: y.value }
  }
  const settle = () => {
    'worklet'
    if (scale.value <= 1.02) back()
  }
  const pinch = Gesture.Pinch()
    .onStart(start)
    .onUpdate((e) => {
      scale.value = Math.min(6, Math.max(0.8, from.value.scale * e.scale))
    })
    .onEnd(settle)
  const pan = Gesture.Pan()
    .averageTouches(true)
    .onStart(start)
    .onUpdate((e) => {
      if (scale.value <= 1) return
      x.value = from.value.x + e.translationX
      y.value = from.value.y + e.translationY
    })
    .onEnd(settle)
  const twice = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (scale.value > 1.02) back()
      else scale.value = withTiming(2.5)
    })
  const lies = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }))
  return (
    // A page of its own needs its own ground for gestures.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, twice)}>
        <View collapsable={false} style={styles.room}>
          <Animated.View style={lies}>{children}</Animated.View>
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  )
}
const styles = StyleSheet.create({
  room: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
})
