import { Image } from 'expo-image'
import { memo, useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { SvgXml } from 'react-native-svg'
import { create } from 'zustand'
import { BOT_FIGURES, type FigureNode, type FigureTone } from '@shared/bot-figures'
import type { BotAvatar, BotAvatarExpressionState, BotAvatarPalette, BotView } from '@shared/bots'
import { request } from '@/core/net/hosts'
import { useTheme } from './theme'

const papers: Record<BotAvatarPalette, string> = {
  fox: '#fa5615',
  slate: '#5d6e84',
  sage: '#2e9e64',
  indigo: '#4f5be6',
  amber: '#f2a516',
  rose: '#e8457a',
  cyan: '#169cb8',
  plum: '#9455d0',
}
/** The color a Bot is known by. */
export const hueOf = (avatar: BotAvatar): string =>
  papers[('palette' in avatar && avatar.palette) || 'indigo'] ?? papers.indigo
const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
/** `share` of the first color, the rest of the second. */
export function mix(a: string, share: number, b: string): string {
  const other = channels(b)
  const mixed = channels(a).map((value, i) => Math.round(value * share + other[i]! * (1 - share)))
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`
}

const drawn = new Map<string, string>()
/** A preset's animal at rest, drawn from the desktop's own facets. */
function animal(avatar: Extract<BotAvatar, { kind: 'preset' }>, small: boolean): string {
  const key = `${avatar.preset}/${avatar.palette}/${small}`
  const known = drawn.get(key)
  if (known) return known
  const paper = papers[avatar.palette] ?? papers.fox
  const ink = '#1c1b18'
  const tones: Record<FigureTone, string> = {
    l: mix(paper, 0.66, '#ffffff'),
    m: paper,
    ml: mix(paper, 0.84, '#fff3c4'),
    md: mix(paper, 0.86, ink),
    d: mix(paper, 0.72, ink),
    dd: mix(paper, 0.58, ink),
    w: '#fffaf4',
    w2: '#efe5da',
    ink,
    beak: '#f5b000',
  }
  const lines = {
    pleat: [tones.w2, 1.3],
    curl: [tones.ml, 2.6],
    spiral: [tones.ml, 4.6],
    spout: ['#8fb5ff', 2.6],
  } as const
  const shape = (node: FigureNode): string => {
    switch (node.k) {
      case 'poly':
        return `<polygon points="${node.pts}" fill="${tones[node.tone]}" stroke="${tones[node.tone]}" stroke-width="0.5" stroke-linejoin="round"/>`
      case 'line': {
        const [color, width] = lines[node.kind]
        return `<path d="${node.d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
      }
      case 'drop':
        return `<circle cx="${node.cx}" cy="${node.cy}" r="${node.r}" fill="${lines.spout[0]}"/>`
      case 'eyes':
        return node.at
          .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${node.r}" fill="${ink}"/>`)
          .join('')
      case 'part':
        return node.kids.map(shape).join('')
    }
  }
  const figure = BOT_FIGURES[avatar.preset] ?? BOT_FIGURES.fox
  const fit = small ? Math.min(1.06, figure.fit + 0.12) : figure.fit
  const [x, y] = small ? [50, 51] : figure.at
  const size = 100 / fit
  const xml = `<svg viewBox="${50 - (x * size) / 100} ${50 - (y * size) / 100} ${size} ${size}">${figure.nodes.map(shape).join('')}</svg>`
  drawn.set(key, xml)
  return xml
}

/** Pictures the computers keep for their Bots, by computer, Bot and file; null while one is read. */
const usePictures = create<Record<string, string | null>>(() => ({}))
function usePicture(hostId: string, botId: string, file: string | undefined): string | null {
  const key = `${hostId}/${botId}/${file}`
  useEffect(() => {
    if (!file || key in usePictures.getState()) return
    usePictures.setState({ [key]: null })
    const forget = () => usePictures.setState(({ [key]: _, ...rest }) => rest, true)
    request<{ dataUrl: string } | null>(hostId, 'bots.readAvatar', { botId, file }).then(
      (read) => (read ? usePictures.setState({ [key]: read.dataUrl }) : undefined),
      forget,
    )
  }, [hostId, botId, file, key])
  return usePictures((s) => s[key] ?? null)
}

const states = { needs_you: 'needs', running: 'working', paused: 'paused', idle: 'idle' } as const
export const faceOf = (bot: BotView): BotAvatarExpressionState =>
  bot.status === 'idle' && bot.unread ? 'done' : states[bot.status]
const fileOf = (avatar: BotAvatar, state: BotAvatarExpressionState) =>
  avatar.kind === 'image'
    ? avatar.file
    : avatar.kind === 'pack'
      ? (avatar.stateFiles?.[state] ?? avatar.file)
      : undefined

/** A Bot's face as it is now: its animal, its picture, or its initials. */
export const BotFace = memo(function BotFace({
  hostId,
  bot,
  size,
}: {
  hostId: string
  bot: BotView
  size: number
}) {
  const t = useTheme()
  const { avatar } = bot
  const picture = usePicture(hostId, bot.id, fileOf(avatar, faceOf(bot)))
  const still = usePicture(hostId, bot.id, fileOf(avatar, 'idle'))
  const shown = picture ?? still
  const paper = papers[('palette' in avatar && avatar.palette) || 'slate'] ?? papers.slate
  const crop = avatar.kind === 'image' ? avatar.crop : undefined
  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: size * 0.29,
          borderColor: t.line,
          backgroundColor:
            shown && avatar.kind === 'image'
              ? t.sub
              : mix(paper, t.dark ? 0.16 : 0.1, t.dark ? t.bg : '#ffffff'),
        },
      ]}
    >
      {avatar.kind === 'preset' ? (
        <SvgXml xml={animal(avatar, size < 40)} width={size} height={size} />
      ) : shown ? (
        <Image
          source={{ uri: shown }}
          style={{
            width: size,
            height: size,
            transform: crop
              ? [
                  { translateX: crop.x * size },
                  { translateY: crop.y * size },
                  { scale: Math.min(4, Math.max(1, crop.scale)) },
                ]
              : [],
          }}
        />
      ) : (
        <Text
          allowFontScaling={false}
          style={{
            fontSize: size * 0.42,
            fontWeight: '700',
            color: mix(paper, t.dark ? 0.58 : 0.74, t.dark ? '#ffffff' : '#000000'),
          }}
        >
          {(avatar.kind === 'monogram' ? avatar.text : bot.name).trim().slice(0, 2).toUpperCase() ||
            'B'}
        </Text>
      )}
    </View>
  )
})

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
})
