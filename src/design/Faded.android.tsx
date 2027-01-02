import type { ReactNode } from 'react'
import { ScrollView, type StyleProp, type ViewStyle } from 'react-native'

/** A list whose two ends fade away rather than stop at a line. */
export const Faded = ({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) => (
  <ScrollView
    showsVerticalScrollIndicator={false}
    fadingEdgeLength={16}
    style={[{ flex: 1 }, style]}
  >
    {children}
  </ScrollView>
)
