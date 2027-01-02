import { View } from 'react-native'
import { T } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { navigation } from '../nav'
import { useEdges } from '../place'
import { Top } from '../Top'

/** Stands where a page of the design is not built yet. */
export function Soon({ route }: { route: { name: string } }) {
  const t = useTheme()
  const { top } = useEdges()
  return (
    <View style={{ flex: 1, paddingTop: top, paddingHorizontal: 20 }}>
      <T style={{ fontSize: 15, color: t.ink3 }}>{route.name}</T>
      <Top left={[{ icon: 'back', name: 'Back', onPress: () => navigation.goBack() }]} />
    </View>
  )
}
