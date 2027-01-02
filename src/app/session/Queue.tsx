import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import type { QueuedPrompt } from '@shared/thread'
import { textOf } from '@/core/rows'
import { Icon, type IconName } from '@/design/Icon'
import { Press, T, tick } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say, type Text } from '@/i18n'

/** How the cards lie: under the box, folded behind each other, or fanned out a step apart. */
const TUCK = 24
const TAB = 42
const ROW = 50
const STEP = 44
const PEEK = 6
const FOLDED_IN = 8
const OPEN_IN = 7
const FOLDS = 2
const OVER = 3
const BAR = 28
const GAP = 6
const TALL = TAB + TUCK
const move = { duration: 340, easing: Easing.bezier(0.3, 1.08, 0.4, 1) }

interface Spot {
  up: number
  side: number
  tall: number
  pad: number
  top: number
  foot: number
  text: number
  card: number
  shade: number
}
const limit = (v: number, low: number, high: number) => {
  'worklet'
  return Math.max(low, Math.min(high, v))
}
const mix = (a: number, b: number, share: number) => {
  'worklet'
  return a + (b - a) * share
}
const dimmed = (k: number) => {
  'worklet'
  return [1, 0.82, 0.64, 0.52][Math.min(k, 3)]!
}
const folded = (i: number): Spot => {
  'worklet'
  const k = Math.min(i, FOLDS)
  return {
    up: k * PEEK,
    side: k * FOLDED_IN,
    tall: TALL,
    pad: TUCK,
    top: 16,
    foot: 0,
    text: limit(1 - i, 0, 1),
    card: limit(FOLDS + 1 - i, 0, 1),
    shade: k,
  }
}
/** Fanned out, the stack scrolls like a periscope: the front card slides behind the box and the next one comes out of the edges at the top. */
const fanned = (pos: number, last: number): Spot => {
  'worklet'
  const s = limit(pos, 0, 1)
  const shape = {
    tall: mix(TALL, ROW, s),
    pad: mix(TUCK, ROW - STEP, s),
    top: mix(16, 13, s),
    foot: mix(0, 13, s),
  }
  if (pos < 0)
    return {
      ...shape,
      up: pos * STEP,
      side: 0,
      text: limit(1 + pos * 1.4, 0, 1),
      card: limit(1 + pos, 0, 1),
      shade: 0,
    }
  if (pos <= last) {
    const low = Math.floor(pos)
    return {
      ...shape,
      up: pos * STEP,
      side: pos * OPEN_IN,
      text: mix(dimmed(low), dimmed(Math.min(low + 1, last)), pos - low),
      card: 1,
      shade: pos,
    }
  }
  const more = pos - last
  const k = Math.min(more, OVER)
  return {
    ...shape,
    up: last * STEP + k * PEEK,
    side: (last + k) * OPEN_IN,
    text: dimmed(last) * limit(1 - more, 0, 1),
    card: limit(OVER - more, 0, 1),
    shade: last + k,
  }
}

/** Somewhere between the two, by how far the stack is fanned out. */
const spotOf = (at: number, off: number, fan: number, last: number): Spot => {
  'worklet'
  const shut = folded(at)
  const wide = fanned(at - off, last)
  return {
    up: mix(shut.up, wide.up, fan),
    side: mix(shut.side, wide.side, fan),
    tall: mix(shut.tall, wide.tall, fan),
    pad: mix(shut.pad, wide.pad, fan),
    top: mix(shut.top, wide.top, fan),
    foot: mix(shut.foot, wide.foot, fan),
    text: mix(shut.text, wide.text, fan),
    card: mix(shut.card, wide.card, fan),
    shade: mix(shut.shade, wide.shade, fan),
  }
}

interface Actions {
  /** Ends the turn and sends this one at once. */
  onNow: (id: string) => void
  onEdit: (item: QueuedPrompt) => void
  onRemove: (id: string) => void
  onResume: () => void
}

/** Messages that wait for the turn to end, as cards behind the upper edge of the message box. */
export function Queue({
  items,
  paused,
  running,
  typing,
  ...actions
}: {
  items: QueuedPrompt[]
  paused: boolean
  running: boolean
  /** The keyboard is up, which leaves room for fewer. */
  typing: boolean
} & Actions) {
  const t = useTheme()
  const n = items.length
  const cap = typing ? 3 : 4
  const most = Math.max(0, n - cap)
  const [wanted, setWanted] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [front, setFront] = useState(0)
  const open = wanted && n > 1
  const fan = useSharedValue(0)
  const off = useSharedValue(0)
  const from = useSharedValue(0)

  useEffect(() => {
    fan.value = withTiming(open ? 1 : 0, move)
  }, [open, fan])
  useEffect(() => {
    if (off.value > most) off.value = withTiming(most, move)
    setFront((now) => Math.min(now, most))
  }, [most, off])

  if (!n) return null
  const shown = Math.min(n, cap)
  const rise =
    n < 2
      ? 0
      : open
        ? (shown - 1) * STEP + Math.min(n - shown, OVER) * PEEK
        : Math.min(n - 1, FOLDS) * PEEK
  const line = open || paused
  const focus = items.some((i) => i.id === picked) ? picked : items[open ? front : 0]?.id

  const turn = (next: boolean) => {
    tick()
    setWanted(next)
    setPicked(null)
    setFront(0)
    off.value = withTiming(0, move)
  }
  const settle = (at: number) => {
    setFront(at)
    setPicked(null)
  }
  const pull = Gesture.Pan()
    .enabled(n > 1)
    .activeOffsetY([-9, 9])
    .failOffsetX([-14, 14])
    .onStart(() => {
      from.value = off.value
    })
    .onUpdate((e) => {
      if (!open || !most) return
      const raw = from.value + e.translationY / STEP
      off.value =
        raw < 0
          ? Math.max(-0.3, raw * 0.3)
          : raw > most
            ? Math.min(most + 0.3, most + (raw - most) * 0.3)
            : raw
    })
    .onEnd((e) => {
      if (!open) {
        if (e.translationY < -14) scheduleOnRN(turn, true)
        return
      }
      if (!most) {
        if (e.translationY > 22) scheduleOnRN(turn, false)
        return
      }
      const at = limit(Math.round(off.value + limit((e.velocityY * 0.054) / STEP, -1, 1)), 0, most)
      off.value = withTiming(at, move)
      scheduleOnRN(settle, at)
    })

  return (
    <GestureDetector gesture={pull}>
      <View style={[styles.stack, { height: TAB + rise + (line ? BAR + GAP : 0) }]}>
        {line && (
          <View style={styles.bar}>
            <View style={[styles.chip, { backgroundColor: t.bg, borderColor: t.line2 }]}>
              {paused && (
                <View style={[styles.paused, { backgroundColor: t.warnBg }]}>
                  <Icon name="pause" size={11} color={t.warnInk} />
                  <T style={{ fontSize: 11, fontWeight: '600', color: t.warnInk }}>
                    {say('Paused')}
                  </T>
                </View>
              )}
              {open && (
                <T style={[styles.small, { color: t.ink2 }]}>
                  {n > cap && !paused
                    ? `${front + 1}–${Math.min(n, front + cap)} / ${n}`
                    : say('{n} queued', { n })}
                </T>
              )}
              {paused && (
                <Pressable hitSlop={10} accessibilityRole="button" onPress={actions.onResume}>
                  <T style={[styles.small, { fontWeight: '600', color: t.blue }]}>
                    {say('Resume')}
                  </T>
                </Pressable>
              )}
            </View>
            {open && (
              <Press
                hitSlop={9}
                onPress={() => turn(false)}
                style={[styles.chip, { backgroundColor: t.card, borderColor: t.line2, gap: 3 }]}
              >
                <T style={[styles.small, { color: t.ink2 }]}>{say('Collapse')}</T>
                <Icon name="chevron-down" size={12} color={t.ink2} />
              </Press>
            )}
          </View>
        )}
        {items
          .map((item, i) => (
            <Card
              key={item.id}
              item={item}
              index={i}
              count={n}
              open={open}
              focus={open && item.id === focus}
              running={running}
              last={cap - 1}
              fan={fan}
              off={off}
              onPress={() => {
                if (n < 2) return
                if (open) {
                  tick()
                  setPicked(item.id)
                } else turn(true)
              }}
              {...actions}
            />
          ))
          // What is in front is drawn last.
          .reverse()}
      </View>
    </GestureDetector>
  )
}

function Card({
  item,
  index,
  count,
  open,
  focus,
  running,
  last,
  fan,
  off,
  onPress,
  onNow,
  onEdit,
  onRemove,
}: {
  item: QueuedPrompt
  index: number
  count: number
  open: boolean
  focus: boolean
  running: boolean
  last: number
  fan: SharedValue<number>
  off: SharedValue<number>
  onPress: () => void
} & Actions) {
  const t = useTheme()
  const at = useSharedValue(index)
  const born = useSharedValue(0)
  const aside = useSharedValue(0)
  useEffect(() => {
    at.value = withTiming(index, move)
  }, [index, at])
  useEffect(() => {
    born.value = withTiming(1, { duration: 320, easing: Easing.bezier(0.3, 1.1, 0.4, 1) })
  }, [born])
  const lies = useAnimatedStyle(() => {
    // The values are read right here, or the style would not know that it hangs on them.
    const p = spotOf(at.value, off.value, fan.value, last)
    return {
      left: p.side,
      right: p.side,
      height: p.tall,
      bottom: TAB + p.up - p.tall,
      paddingBottom: p.pad,
      borderTopLeftRadius: p.top,
      borderTopRightRadius: p.top,
      borderBottomLeftRadius: p.foot,
      borderBottomRightRadius: p.foot,
      opacity: p.card * born.value,
      transform: [{ translateY: (1 - born.value) * 46 }, { translateX: aside.value }],
    }
  })
  const fades = useAnimatedStyle(() => ({
    opacity: focus ? 1 : spotOf(at.value, off.value, fan.value, last).text,
  }))
  const shade = useAnimatedStyle(() => ({
    opacity: Math.min(spotOf(at.value, off.value, fan.value, last).shade, 3) * 0.2,
  }))
  const gone = () => onRemove(item.id)
  const swipe = Gesture.Pan()
    .enabled(count === 1 || open)
    .activeOffsetX(-12)
    .failOffsetX(12)
    .failOffsetY([-10, 10])
    .onUpdate((e) => {
      aside.value = Math.min(0, e.translationX)
    })
    .onEnd((e) => {
      if (e.translationX < -90) {
        aside.value = withTiming(-420, { duration: 180 }, (done) => {
          if (done) scheduleOnRN(gone)
        })
      } else aside.value = withSpring(0, { duration: 300, dampingRatio: 0.8 })
    })
  const acts = count === 1 || focus
  const button = (icon: IconName, name: Text, run: () => void) => (
    <Press
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityLabel={say(name)}
      onPress={() => {
        tick()
        run()
      }}
      style={styles.action}
    >
      <Icon name={icon} size={16} color={t.ink2} />
    </Press>
  )
  return (
    <GestureDetector gesture={swipe}>
      <Animated.View
        style={[
          styles.card,
          {
            backgroundColor: focus ? t.queueFront : t.queue,
            borderColor: focus ? t.queueEdge : t.line2,
            boxShadow: focus
              ? `0 3px 16px rgba(0,0,0,${t.dark ? 0.44 : 0.08})`
              : open
                ? '0 1px 8px rgba(0,0,0,0.05)'
                : undefined,
          },
          lies,
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.shade, { backgroundColor: t.bg }, shade]}
        />
        <Pressable onPress={onPress} accessibilityRole="button" style={styles.press}>
          <Animated.View style={[styles.line, fades]}>
            <View
              style={[
                styles.number,
                focus
                  ? { backgroundColor: t.sendBg, borderColor: t.sendBg }
                  : { backgroundColor: t.card, borderColor: t.queueEdge },
              ]}
            >
              <T style={[styles.digit, { color: focus ? t.send : t.ink2 }]}>{index + 1}</T>
            </View>
            <T lines={1} style={[styles.text, { color: t.ink }]}>
              {textOf(item.content) || say('Picture')}
            </T>
            {count > 1 && !open && index === 0 && (
              <>
                <T style={{ fontSize: 12, fontWeight: '500', color: t.ink2 }}>
                  {say('{n} queued', { n: count })}
                </T>
                <Icon name="chevron-up" size={12} color={t.ink2} />
              </>
            )}
          </Animated.View>
        </Pressable>
        {acts && (
          <View style={styles.actions}>
            {running && (
              <Press
                hitSlop={{ top: 6, bottom: 6 }}
                accessibilityLabel={say('Send now')}
                onPress={() => {
                  tick()
                  onNow(item.id)
                }}
                style={[styles.action, { backgroundColor: t.sendBg }]}
              >
                <Icon name="arrow-up-02" size={15} color={t.send} />
              </Press>
            )}
            {button('edit', 'Edit', () => onEdit(item))}
            {button('close', 'Remove', gone)}
          </View>
        )}
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  stack: { marginHorizontal: 22 },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: BAR,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chip: {
    height: 24,
    gap: 6,
    paddingHorizontal: 9,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
  },
  paused: {
    height: 18,
    gap: 3,
    marginLeft: -5,
    paddingHorizontal: 6,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
  },
  small: { fontSize: 11.5, fontWeight: '500' },
  card: {
    position: 'absolute',
    paddingRight: 11,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  shade: { zIndex: 0 },
  press: { flex: 1, alignSelf: 'stretch', justifyContent: 'center', paddingLeft: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  number: {
    width: 18,
    height: 18,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digit: { fontSize: 11, lineHeight: 14, fontWeight: '600' },
  text: { flex: 1, fontSize: 14, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: 2, marginLeft: 8, marginRight: -5 },
  action: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
