import { useEffect, useRef, useState, type ReactNode } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { EASE } from './theme'

const move = { duration: 340, easing: Easing.bezier(...EASE) }

/** What opens and closes under a line. Closed, its content is not there at all. */
export function Fold({
  open,
  style,
  onClosed,
  children,
}: {
  open: boolean
  style?: StyleProp<ViewStyle>
  onClosed?: () => void
  children: ReactNode
}) {
  const [there, setThere] = useState(open)
  const share = useSharedValue(open ? 1 : 0)
  const tall = useSharedValue(0)
  const first = useRef(true)
  if (open && !there) setThere(true)
  const gone = () => {
    setThere(false)
    onClosed?.()
  }
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    share.value = withTiming(open ? 1 : 0, move, (done) => {
      if (done && !open) scheduleOnRN(gone)
    })
  }, [open])
  const box = useAnimatedStyle(() =>
    // Left to itself while open, so what is in it may grow.
    share.value === 1
      ? { height: 'auto', opacity: 1 }
      : { height: tall.value * share.value, opacity: share.value },
  )
  if (!there) return null
  return (
    <Animated.View style={[styles.box, style, box]}>
      <View
        onLayout={(e) => {
          tall.value = e.nativeEvent.layout.height
        }}
        style={styles.inside}
      >
        {children}
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
  // Its own height, whatever the box lets be seen of it.
  inside: { flexShrink: 0 },
})
