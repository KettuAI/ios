import { requireNativeView } from 'expo'
import type { ReactNode } from 'react'
import { ScrollView, type StyleProp, type ViewProps, type ViewStyle } from 'react-native'

const Native = requireNativeView<ViewProps & { ends?: number }>('KettuNative', 'Faded')

/** A list whose two ends fade away rather than stop at a line. */
export const Faded = ({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) => (
  <Native ends={16} style={[{ flex: 1 }, style]}>
    <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
      {children}
    </ScrollView>
  </Native>
)
