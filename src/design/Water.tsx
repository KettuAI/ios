import { memo } from 'react'
import { StyleSheet, View, type ViewStyle } from 'react-native'
import Animated, { cubicBezier, useReducedMotion, type CSSStyle } from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'
import { useTheme } from './theme'

/** The water's rising edge as points down the card, one wave every `length`. */
const edgeOf = (x: number, wave: number, length: number, height: number) =>
  Array.from({ length: Math.ceil(height / 2) + 1 }, (_, i) => {
    const y = i * 2
    return `${(x + wave * Math.cos((2 * Math.PI * y) / length)).toFixed(1)} ${y}`
  }).join('L')
const settles: CSSStyle<ViewStyle> = {
  transitionProperty: 'transform',
  transitionDuration: 500,
  transitionTimingFunction: cubicBezier(0.22, 1, 0.36, 1),
}
/** What the layers start before the card with, so their left end never comes in. */
const LEAD = 16

const Layer = memo(function Layer({
  width,
  height,
  color,
  front,
  still,
  deep,
}: {
  width: number
  height: number
  color: string
  front?: boolean
  still: boolean
  deep: number
}) {
  const { water } = useTheme()
  const length = front ? 40 : 58
  const tall = height + length
  const end = width + LEAD + (front ? 0 : 3.6)
  const edge = edgeOf(end, front ? 2.8 : 2.2, length, tall)
  const id = front ? 'front' : 'back'
  const flows: CSSStyle<ViewStyle> = {
    animationName: { to: { transform: [{ translateY: -length }] } },
    animationDuration: front ? 5400 : 7200,
    animationTimingFunction: 'linear',
    animationIterationCount: 'infinite',
    animationDirection: front ? 'normal' : 'reverse',
  }
  return (
    <Animated.View style={[styles.layer, { width: width + 26, height: tall }, !still && flows]}>
      <Svg width={width + 26} height={tall}>
        <Defs>
          <LinearGradient
            id={id}
            gradientUnits="userSpaceOnUse"
            x1={front ? LEAD : width - 32}
            y1={0}
            x2={end}
            y2={0}
          >
            <Stop offset={0} stopColor={color} stopOpacity={front ? water.from : 0} />
            <Stop offset={1} stopColor={color} stopOpacity={front ? deep : water.behind} />
          </LinearGradient>
        </Defs>
        <Path d={`M0 0L${edge}L0 ${tall}Z`} fill={`url(#${id})`} />
        {front && (
          <Path
            d={`M${edge}`}
            stroke={color}
            strokeOpacity={water.edge}
            strokeWidth={1.15}
            fill="none"
          />
        )}
      </Svg>
    </Animated.View>
  )
})

/** Fills a card from its left up to `percent`, two edges flowing past each other. */
export function Water({
  percent,
  width,
  height,
  color,
  deep,
}: {
  percent: number
  width: number
  height: number
  color: string
  /** How strong it is at its edge, where not as always. */
  deep?: number
}) {
  const { water } = useTheme()
  const still = useReducedMotion()
  const layer = { width, height, color, still, deep: deep ?? water.to }
  const at = ((Math.min(100, Math.max(0, percent)) - 100) / 100) * width
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[StyleSheet.absoluteFill, { transform: [{ translateX: at }] }, settles]}
      >
        <Layer {...layer} />
        <Layer {...layer} front />
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, left: -LEAD },
})
