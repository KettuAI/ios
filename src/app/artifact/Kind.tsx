import { memo } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { SvgXml } from 'react-native-svg'
import type { Kind } from '@/core/artifact/files'
import { mix } from '@/design/BotFace'
import { useTheme, type Theme } from '@/design/theme'
import type { Text } from '@/i18n'

export const kindNames: Record<Kind, { one: Text; many: Text }> = {
  page: { one: 'Page', many: 'Pages' },
  document: { one: 'Document', many: 'Documents' },
  canvas: { one: 'Canvas', many: 'Canvases' },
  slides: { one: 'Slides', many: 'Slides' },
  sheet: { one: 'Sheet', many: 'Sheets' },
  diagram: { one: 'Diagram', many: 'Diagrams' },
}
const colors: Record<Kind, string> = {
  page: '#3c85e9',
  document: '#22a06b',
  canvas: '#8b5cf6',
  slides: '#f2581b',
  sheet: '#0f9fb5',
  diagram: '#d99a00',
}

const draw = (kind: Kind, t: Theme): string => {
  const c = colors[kind]
  const line = (x: number, y: number, w: number, o = 0.25, h = 4, r = 2) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}" opacity="${o}"/>`
  const card = (x: number, y: number, w: number, h: number, r = 7) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${t.card}" stroke="${c}" stroke-opacity="0.4"/>`
  const bars = [22, 30, 26, 38, 34, 46]
  const inside = {
    page: () =>
      line(14, 14, 50, 1, 6, 3) +
      line(14, 26, 84) +
      bars.map((h, i) => line(14 + i * 22, 80 - h, 14, i === 5 ? 1 : 0.35, h, 3)).join(''),
    document: () =>
      line(38, 12, 60, 1, 6, 3) +
      [80, 74, 48, 80, 66, 30]
        .map((w, i) => line(38, [26, 35, 44, 56, 65, 74][i]!, w, 0.3))
        .join(''),
    slides: () =>
      `<rect x="18" y="14" width="120" height="66" rx="7" fill="${c}" opacity="0.14"/>` +
      line(32, 34, 58, 1, 8, 4) +
      line(32, 50, 40, 0.45) +
      `<circle cx="116" cy="52" r="13" fill="${c}" opacity="0.5"/>`,
    canvas: () =>
      [14, 22, 10]
        .map((y, i) => {
          const x = 12 + i * 50
          return (
            card(x, y, 36, 62) +
            line(x + 7, y + 10, 22, 0.8, 5) +
            line(x + 7, y + 20, 16, 0.35) +
            line(x + 7, y + 32, 22, 0.25, 20, 4)
          )
        })
        .join(''),
    sheet: () =>
      [0, 1, 2, 3, 4]
        .flatMap((y) =>
          [0, 1, 2, 3].map((x) =>
            line(16 + x * 32, 14 + y * 14, 26, y ? (x ? 0.22 : 0.5) : 1, 8, 2.5),
          ),
        )
        .join(''),
    diagram: () =>
      `<path d="M78 30v14M78 44H40v12M78 44h38v12" fill="none" stroke="${c}" stroke-width="2" opacity="0.55"/>` +
      line(56, 12, 44, 1, 18, 6) +
      card(18, 57, 44, 20, 6) +
      card(94, 57, 44, 20, 6),
  }[kind]()
  return `<svg viewBox="0 0 156 90">${inside}</svg>`
}
const drawn = new Map<string, string>()
/** What stands for an artifact in a list: a picture of its kind, which needs nothing read. */
export const KindPicture = memo(function KindPicture({
  kind,
  width,
  style,
}: {
  kind: Kind
  width: number
  style?: StyleProp<ViewStyle>
}) {
  const t = useTheme()
  const key = `${kind}/${t.dark}`
  const xml = drawn.get(key) ?? draw(kind, t)
  drawn.set(key, xml)
  return (
    <View
      style={[
        styles.ground,
        {
          borderColor: t.line,
          experimental_backgroundImage: `linear-gradient(160deg, ${mix(colors[kind], t.dark ? 0.2 : 0.13, t.card)}, ${t.card} 90%)`,
        },
        style,
      ]}
    >
      <SvgXml xml={xml} width={width} height={(width * 90) / 156} />
    </View>
  )
})

const styles = StyleSheet.create({
  ground: {
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
})
