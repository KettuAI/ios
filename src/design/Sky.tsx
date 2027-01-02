import type { ReactNode } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import { Shade } from './Shade'
import { useTheme } from './theme'

const flakes = [
  [60, 90, 2],
  [330, 70, 3],
  [290, 160, 4],
  [90, 190, 2],
  [210, 60, 3],
  [360, 210, 4],
  [30, 250, 2],
] as const
/** How much of a page the sky takes: less on a short screen, so what is below it still fits. */
export const useSky = () => Math.min(400, Math.round(useWindowDimensions().height * 0.457))

/** A winter sky over hills of snow, at the top of the pages one sees once. */
export function Sky({ children }: { children?: ReactNode }) {
  const t = useTheme()
  const height = useSky()
  const [high, low] = t.dark ? ['#1b2a3f', '#212b38'] : ['#cfe2f7', '#eaf2fb']
  return (
    <View style={{ height, overflow: 'hidden' }}>
      <Shade image={`linear-gradient(${high}, ${low} 78%)`} style={StyleSheet.absoluteFill} />
      <Svg
        viewBox="0 0 402 400"
        preserveAspectRatio="xMidYMax slice"
        width="100%"
        height="100%"
        opacity={t.dark ? 0.12 : 1}
        style={StyleSheet.absoluteFill}
      >
        <Path
          d="M0 300c70-60 130-20 210-50s120-50 192-16v166H0z"
          fill="#ffffff"
          fillOpacity={0.7}
        />
        <Path d="M0 340c90-40 180 0 250-20s100-30 152-10v90H0z" fill="#ffffff" />
        {flakes.map(([x, y, r]) => (
          <Circle key={x} cx={x} cy={y} r={r} fill="#ffffff" />
        ))}
      </Svg>
      <Shade image={`linear-gradient(${t.clear}, ${t.bg})`} style={styles.ground} />
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  ground: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 90 },
})
