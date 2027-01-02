import { Image, type ImageProps } from 'expo-image'
import { useEffect, useState } from 'react'
import { Image as Native, Pressable, View, type StyleProp, type ViewStyle } from 'react-native'
import { dataUrlOf, textOf, type Version } from '@/core/artifact/files'
import { useTheme } from '@/design/theme'
import { Large, useDrawn } from '../session/Picture'

interface Found {
  uri: string
  width: number
  height: number
}

/** A picture that lies beside what an artifact holds. With a `width` it is as tall as it has to be. */
export function Side({
  version,
  path,
  alt,
  width,
  fit = 'contain',
  style,
}: {
  version: Version
  path: string
  alt?: string
  width?: number
  fit?: ImageProps['contentFit']
  style?: StyleProp<ViewStyle>
}) {
  const t = useTheme()
  const [found, setFound] = useState<Found | null>(null)
  const [source, setSource] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const lines = /\.svg$/i.test(path)
  const drawn = useDrawn('svg', lines ? source : null)
  useEffect(() => {
    let here = true
    void (async () => {
      if (lines) {
        const text = await textOf(version, path)
        if (here) setSource(text)
        return
      }
      const uri = await dataUrlOf(version, path)
      if (!uri) return
      const size = await Native.getSize(uri).catch(() => ({ width: 3, height: 2 }))
      if (here) setFound({ uri, width: size.width, height: size.height })
    })().catch(() => undefined)
    return () => void (here = false)
  }, [version, path, lines])
  const picture = lines ? drawn?.uri && { ...drawn, uri: drawn.uri } : found
  const ratio = picture ? picture.width / picture.height : 1.6
  const room = width === undefined ? { flex: 1 } : { width, height: width / ratio }
  const inside = picture && (
    <Image source={{ uri: picture.uri }} contentFit={fit} style={{ flex: 1, borderRadius: 12 }} />
  )
  const look = [room, !picture && { borderRadius: 12, backgroundColor: t.sub }, style]
  if (width === undefined)
    return (
      <View accessible accessibilityRole="image" accessibilityLabel={alt} style={look}>
        {inside}
      </View>
    )
  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={alt}
        disabled={!picture}
        onPress={() => setOpen(true)}
        style={look}
      >
        {inside}
      </Pressable>
      {open && picture && <Large {...picture} close={() => setOpen(false)} />}
    </>
  )
}
