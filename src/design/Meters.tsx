import { memo } from 'react'
import Svg, { Circle, Path } from 'react-native-svg'
import { useTheme } from './theme'

const SIZE = 15
const MID = SIZE / 2
/** How much of an allowance is used: amber from 70 percent, red from 90. */
export const Ring = memo(function Ring({ percent }: { percent: number }) {
  const t = useTheme()
  const color = percent >= 90 ? t.meter.red : percent >= 70 ? t.meter.amber : t.meter.blue
  return (
    <Svg width={SIZE} height={SIZE}>
      <Circle cx={MID} cy={MID} r={6.35} stroke={t.sub2} strokeWidth={2.3} fill="none" />
      <Circle
        cx={MID}
        cy={MID}
        r={6.35}
        stroke={color}
        strokeWidth={2.3}
        strokeLinecap="round"
        strokeDasharray={[percent * 0.399, 50]}
        rotation={-90}
        origin={[MID, MID]}
        fill="none"
      />
    </Svg>
  )
})
/** How full the context is: blue from 50 percent, orange from 80, red from 95. */
export const Pie = memo(function Pie({ percent }: { percent: number }) {
  const t = useTheme()
  const { green, blue, orange, red } = t.meter
  const color = percent >= 95 ? red : percent >= 80 ? orange : percent >= 50 ? blue : green
  return (
    <Svg width={SIZE} height={SIZE}>
      <Circle cx={MID} cy={MID} r={MID} fill={color} opacity={0.16} />
      <Circle
        cx={MID}
        cy={MID}
        r={MID / 2}
        stroke={color}
        strokeWidth={MID}
        strokeDasharray={[percent * 0.2356, 40]}
        rotation={-90}
        origin={[MID, MID]}
        fill="none"
      />
    </Svg>
  )
})
/** The arrow of the send button, heavier than the icon set's since it stands in a filled circle. */
export const Up = ({ size, color }: { size: number; color: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M12 19.4V5.2M5.8 11.2 12 5l6.2 6.2"
      stroke={color}
      strokeWidth={2.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </Svg>
)
/** The steps of a plan as a ring: done, at work, still to come. */
export const Steps = memo(function Steps({ steps }: { steps: ('done' | 'run' | 'todo')[] }) {
  const t = useTheme()
  const color = { done: t.ok, run: t.fox, todo: t.line2 }
  const r = 6.25
  const round = 2 * Math.PI * r
  const gap = steps.length > 1 ? Math.min(2.2, round / steps.length / 2.5) : 0
  return (
    <Svg width={SIZE} height={SIZE}>
      {steps.map((step, i) => (
        <Circle
          key={i}
          cx={MID}
          cy={MID}
          r={r}
          stroke={color[step]}
          strokeWidth={2.5}
          strokeDasharray={[round / steps.length - gap, round]}
          rotation={-90 + (360 / steps.length) * i}
          origin={[MID, MID]}
          fill="none"
        />
      ))}
    </Svg>
  )
})
/** A project's folder. */
export const Folder = memo(function Folder({ size = 15 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill="#1a8cf0"
        d="M2.5 6.6A2.6 2.6 0 0 1 5.1 4h3.6c.7 0 1.4.3 1.9.8l.9.9c.2.2.5.3.8.3h6.1A2.6 2.6 0 0 1 21 8.6V12H2.5V6.6Z"
      />
      <Path
        fill="#45b6ff"
        d="M2 11.6A2.6 2.6 0 0 1 4.6 9h14.8a2.6 2.6 0 0 1 2.6 2.6v4.8a3.6 3.6 0 0 1-3.6 3.6H5.6A3.6 3.6 0 0 1 2 16.4v-4.8Z"
      />
    </Svg>
  )
})
