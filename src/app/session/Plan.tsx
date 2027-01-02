import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { cubicBezier } from 'react-native-reanimated'
import type { PlanItem } from '@shared/thread'
import { Icon } from '@/design/Icon'
import { Steps } from '@/design/Meters'
import { Dots, Press, T } from '@/design/parts'
import { EASE, useTheme } from '@/design/theme'
import { t as say } from '@/i18n'

const stateOf = (item: PlanItem) =>
  item.status === 'completed' ? 'done' : item.status === 'in_progress' ? 'run' : 'todo'

/** What the session is called and, under it, how far its plan is or where it works. */
export function Title({
  title,
  plan,
  open,
  onPlan,
  branch,
  note,
}: {
  title: string
  plan: PlanItem[]
  open: boolean
  onPlan: () => void
  branch?: string
  note: string
}) {
  const t = useTheme()
  const at = plan.findIndex((i) => i.status !== 'completed')
  const line = [styles.line, { color: t.ink2 }]
  return (
    <>
      <T lines={1} style={[styles.title, { color: t.ink }]}>
        {title}
      </T>
      {at >= 0 ? (
        <Press
          onPress={onPlan}
          hitSlop={10}
          accessibilityLabel={say('The whole plan')}
          accessibilityState={{ expanded: open }}
          style={styles.row}
        >
          <Steps steps={plan.map(stateOf)} />
          <T lines={1} style={line}>
            {at + 1}/{plan.length} {plan[at]!.content}
          </T>
          <Icon name={open ? 'chevron-up' : 'chevron-down'} size={12} color={t.ink3} />
        </Press>
      ) : branch ? (
        <View style={styles.row}>
          <Icon name="branch" size={13} color={t.ink2} />
          <T lines={1} style={line}>
            {branch}
          </T>
        </View>
      ) : (
        !!note && (
          <T lines={1} style={line}>
            {note}
          </T>
        )
      )}
    </>
  )
}

const comes = {
  animationName: {
    from: { opacity: 0, transform: [{ translateY: -8 }, { scale: 0.94 }] },
    to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  },
  animationDuration: 240,
  animationTimingFunction: cubicBezier(...EASE),
} as const
/** The steps of the plan, under the title. */
export function PlanList({
  items,
  top,
  onClose,
}: {
  items: PlanItem[]
  top: number
  onClose: () => void
}) {
  const t = useTheme()
  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable
        accessibilityLabel={say('Close')}
        onPress={onClose}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View
        style={[
          styles.list,
          { top, backgroundColor: t.card, borderColor: t.glassLine, boxShadow: t.glassShadow },
          comes,
        ]}
      >
        {items.map((item, i) => {
          const at = stateOf(item)
          return (
            <View key={i} style={styles.step}>
              <View style={styles.mark}>
                {at === 'done' ? (
                  <Icon name="check" size={17} color={t.ok} />
                ) : at === 'run' ? (
                  <Dots />
                ) : (
                  <View style={[styles.todo, { borderColor: t.line2 }]} />
                )}
              </View>
              <T
                lines={2}
                style={{
                  flex: 1,
                  fontSize: 15,
                  lineHeight: 20,
                  fontWeight: at === 'run' ? '600' : '400',
                  color: at === 'done' ? t.ink3 : at === 'run' ? t.ink : t.ink2,
                }}
              >
                {item.content}
              </T>
            </View>
          )
        })}
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  title: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  row: { height: 20, maxWidth: '100%', gap: 5, flexDirection: 'row', alignItems: 'center' },
  line: { flexShrink: 1, fontSize: 13, lineHeight: 17 },
  list: {
    position: 'absolute',
    left: 60,
    right: 60,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 22,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  step: { minHeight: 38, gap: 10, flexDirection: 'row', alignItems: 'center' },
  mark: { width: 17, alignItems: 'center' },
  todo: { width: 13, height: 13, borderRadius: 7, borderWidth: 1.6 },
})
