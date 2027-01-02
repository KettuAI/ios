import { useEffect } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { tick } from '@/design/parts'
import { Icon, type IconName } from '@/design/Icon'
import { Shade } from '@/design/Shade'
import { useTheme } from '@/design/theme'
import { t as say, type Text } from '@/i18n'
import { setTab, TABS, useEdges, usePlace, type Tab } from './place'

const faces: Record<Tab, { icon: IconName; name: Text }> = {
  home: { icon: 'home', name: 'Home' },
  library: { icon: 'library', name: 'Library' },
  computers: { icon: 'laptop', name: 'Computers' },
}
const HEIGHT = 44
const PAD = 4
const settle = { duration: 380, easing: Easing.bezier(0.3, 1.3, 0.45, 1) }
const last = TABS.length - 1

/** The bottom bar: a tap opens a page; held, a lens follows the finger and the page opens where it lifts. */
export function Dock({ ground, asked }: { ground: 'bg' | 'page'; asked: boolean }) {
  const t = useTheme()
  const { dock } = useEdges()
  const tab = usePlace((s) => s.tab)
  const wide = useSharedValue(0)
  /** Where the lens is, counted in places. */
  const at = useSharedValue(TABS.indexOf(tab))
  const held = useSharedValue(0)
  const over = useSharedValue(TABS.indexOf(tab))

  useEffect(() => {
    const to = TABS.indexOf(tab)
    over.value = to
    at.value = withTiming(to, settle)
  }, [tab, at, over])

  const follow = (x: number) => {
    'worklet'
    const place = (wide.value - 2 * PAD) / TABS.length
    const raw = (x - PAD) / place - 0.5
    // Past either end it gives a little and no more.
    const past = raw < 0 ? raw : raw > last ? raw - last : 0
    at.value = withTiming(raw - past + (past / (1 + Math.abs(past) * 3)) * 0.35, {
      duration: 70,
      easing: Easing.linear,
    })
    const index = Math.max(0, Math.min(last, Math.round(raw)))
    if (index !== over.value) {
      over.value = index
      scheduleOnRN(tick)
    }
  }
  const open = (index: number) => setTab(TABS[index]!)
  const drag = Gesture.Pan()
    .minDistance(0)
    .maxPointers(1)
    .onBegin((e) => {
      held.value = withTiming(1, { duration: 180 })
      follow(e.x)
    })
    .onUpdate((e) => follow(e.x))
    .onFinalize((_, good) => {
      held.value = withTiming(0, { duration: 260 })
      at.value = withTiming(over.value, settle)
      if (good) scheduleOnRN(open, over.value)
    })
  // A finger that does not move at all is no drag to Android.
  const tap = Gesture.Tap()
    .maxDuration(60_000)
    .onEnd((_, good) => {
      if (good) scheduleOnRN(open, over.value)
    })

  const moves = useAnimatedStyle(() => ({
    width: wide.value ? (wide.value - 2 * PAD) / TABS.length : 0,
    transform: [
      { translateX: at.value * ((wide.value - 2 * PAD) / TABS.length) },
      { scaleX: 1 + held.value * 0.1 },
      { scaleY: 1 + held.value * 0.16 },
    ],
  }))
  const lens = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(held.value, [0, 1], [t.selected, t.lens]),
  }))
  const raised = useAnimatedStyle(() => ({ opacity: held.value }))
  return (
    <>
      <Shade
        image={`linear-gradient(${t[ground]}00, ${t[ground]} 26%)`}
        style={[styles.fade, { height: dock + 69 }]}
      />
      <GestureDetector gesture={Gesture.Simultaneous(drag, tap)}>
        <View
          accessibilityRole="tablist"
          onLayout={(e: LayoutChangeEvent) => {
            wide.value = e.nativeEvent.layout.width
          }}
          style={[styles.bar, { bottom: dock }]}
        >
          <Animated.View style={[styles.place, moves]}>
            <Animated.View
              style={[styles.lens, styles.raised, { boxShadow: t.lensShadow }, raised]}
            />
            <Animated.View style={[styles.lens, lens]} />
          </Animated.View>
          {TABS.map((name, index) => (
            <Place
              key={name}
              name={name}
              index={index}
              on={tab === name}
              dot={asked && name === 'home' && tab !== 'home'}
              over={over}
              held={held}
            />
          ))}
        </View>
      </GestureDetector>
    </>
  )
}

function Place({
  name,
  index,
  on,
  dot,
  over,
  held,
}: {
  name: Tab
  index: number
  on: boolean
  dot: boolean
  over: SharedValue<number>
  held: SharedValue<number>
}) {
  const t = useTheme()
  const grows = useAnimatedStyle(() => ({
    transform: [
      {
        scale: withSpring(held.value > 0 && over.value === index ? 1.16 : 1, {
          duration: 320,
          dampingRatio: 0.7,
        }),
      },
    ],
  }))
  // The darker copy lies over the quiet one, so the color follows the lens without a render.
  const dark = useAnimatedStyle(() => ({
    opacity: withTiming(over.value === index ? 1 : 0, { duration: 140 }),
  }))
  return (
    <Animated.View
      accessible
      accessibilityRole="tab"
      accessibilityLabel={say(faces[name].name)}
      accessibilityState={{ selected: on }}
      onAccessibilityTap={() => setTab(name)}
      style={[styles.spot, grows]}
    >
      <Icon name={faces[name].icon} size={25} color={t.ink3} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.spot, dark]}>
        <Icon name={faces[name].icon} size={25} color={t.ink} />
      </Animated.View>
      {dot && (
        <View
          style={[styles.dot, { backgroundColor: t.fox, boxShadow: `0 0 0 3px ${t.foxRing}` }]}
        />
      )}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bar: {
    position: 'absolute',
    alignSelf: 'center',
    width: '64%',
    maxWidth: 300,
    height: HEIGHT,
    paddingHorizontal: PAD,
    flexDirection: 'row',
  },
  place: {
    position: 'absolute',
    left: PAD,
    top: 0,
    bottom: 0,
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  lens: { flex: 1, borderRadius: 21, borderCurve: 'continuous' },
  raised: { position: 'absolute', left: 8, right: 8, top: 1, bottom: 1 },
  dot: {
    position: 'absolute',
    top: 8,
    left: '50%',
    marginLeft: 6,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  spot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
})
