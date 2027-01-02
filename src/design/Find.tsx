import { StyleSheet, TextInput, View } from 'react-native'
import { t as say } from '@/i18n'
import { Icon } from './Icon'
import { Press } from './parts'
import { plain, useTheme } from './theme'

/** A field at the head of a list that narrows it. */
export function Find({
  text,
  onChange,
  hint,
}: {
  text: string
  onChange: (text: string) => void
  hint: string
}) {
  const t = useTheme()
  return (
    <View style={[styles.field, { backgroundColor: t.sub2 }]}>
      <Icon name="search" size={18} color={t.ink3} />
      <TextInput
        value={text}
        onChangeText={onChange}
        placeholder={hint}
        placeholderTextColor={t.ink3}
        accessibilityLabel={hint}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        style={[plain, styles.text, { color: t.ink }]}
      />
      {!!text && (
        <Press hitSlop={10} accessibilityLabel={say('Clear')} onPress={() => onChange('')}>
          <Icon name="close" size={17} color={t.ink3} />
        </Press>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  field: {
    height: 44,
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 14,
    paddingHorizontal: 13,
    borderRadius: 14,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
  },
  text: { flex: 1, height: 44, paddingVertical: 0, fontSize: 16 },
})
