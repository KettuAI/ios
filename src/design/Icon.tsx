import { memo } from 'react'
import { Text } from 'react-native'
import { codes } from './icon-codes'

export type IconName = keyof typeof codes

/** An icon is a letter of the app's own font, so a long list of them costs what its text does. */
export const Icon = memo(function Icon({
  name,
  size,
  color,
}: {
  name: IconName
  size: number
  color: string
}) {
  return (
    <Text
      aria-hidden
      allowFontScaling={false}
      style={{
        fontFamily: 'KettuIcons',
        fontSize: size,
        lineHeight: size,
        width: size,
        height: size,
        color,
        textAlign: 'center',
        includeFontPadding: false,
      }}
    >
      {String.fromCharCode(codes[name])}
    </Text>
  )
})
