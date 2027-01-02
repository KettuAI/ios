import { View, type StyleProp, type ViewStyle } from 'react-native'

/** A gradient that lets touches through. */
export const Shade = ({ image, style }: { image: string; style: StyleProp<ViewStyle> }) => (
  <View pointerEvents="none" style={[style, { experimental_backgroundImage: image }]} />
)
