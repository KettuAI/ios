import type {
  Bullet,
  Column,
  Deck as Content,
  Slide,
  SlideElement,
  TextStyle,
} from '@shared/artifact-slides'
import { memo, useMemo, useState, type ReactNode } from 'react'
import {
  FlatList,
  Modal,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type TextStyle as Look,
  type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Version } from '@/core/artifact/files'
import { palettes, readDeck, sizeOf, type Palette } from '@/core/artifact/slides'
import { Glass } from '@/design/Glass'
import { Icon } from '@/design/Icon'
import { Press, T } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { Nothing } from '../Page'
import { useEdges } from '../place'
import { DiagramOf } from './Diagram'
import { Side } from './Side'

/** A text of a slide, which is scaled as a whole, so never by the size the user reads at. */
const Say = ({ size, style, children }: { size: number; style?: Look; children: ReactNode }) => (
  <Text allowFontScaling={false} style={[{ fontSize: size, lineHeight: size * 1.25 }, style]}>
    {children}
  </Text>
)
const Points = ({ bullets, c, size = 32 }: { bullets: Bullet[]; c: Palette; size?: number }) => (
  <View style={{ gap: size * 0.44 }}>
    {bullets.map((bullet, i) => {
      const { text, bullets: under } =
        typeof bullet === 'string' ? { text: bullet, bullets: [] } : bullet
      const point = (key: number, words: string, of: number, color: string) => (
        <View key={key} style={{ flexDirection: 'row' }}>
          <Say size={of} style={{ width: of * 1.1, color: c.accent }}>
            {color === c.text ? '•' : '◦'}
          </Say>
          <Say size={of} style={{ flex: 1, color }}>
            {words}
          </Say>
        </View>
      )
      return (
        <View key={i} style={{ gap: 10 }}>
          {point(i, text, size, c.text)}
          {under.length > 0 && (
            <View style={{ gap: 10, paddingLeft: 35 }}>
              {under.map((words, j) => point(j, words, size * 0.875, c.muted))}
            </View>
          )}
        </View>
      )
    })}
  </View>
)
const Table = ({ rows, size, c }: { rows: string[][]; size: number; c: Palette }) => (
  <View style={{ borderTopWidth: 1, borderLeftWidth: 1, borderColor: c.line }}>
    {rows.map((cells, i) => (
      <View key={i} style={{ flexDirection: 'row', backgroundColor: i ? undefined : c.surface }}>
        {cells.map((cell, j) => (
          <View
            key={j}
            style={{
              flex: 1,
              borderRightWidth: 1,
              borderBottomWidth: 1,
              borderColor: c.line,
              paddingHorizontal: size * 0.6,
              paddingVertical: size * 0.35,
            }}
          >
            <Say size={size} style={{ color: c.text, fontWeight: i ? undefined : 'bold' }}>
              {cell}
            </Say>
          </View>
        ))}
      </View>
    ))}
  </View>
)
const place = { left: 'flex-start', center: 'center', right: 'flex-end' } as const
const stand = { top: 'flex-start', middle: 'center', bottom: 'flex-end' } as const

function Element({ of, version, c }: { of: SlideElement; version: Version; c: Palette }) {
  const box: ViewStyle = { position: 'absolute', left: of.x, top: of.y, width: of.w, height: of.h }
  const words = (text: string, look: TextStyle, middle?: boolean) => {
    const align = look.align ?? (middle ? 'center' : 'left')
    const size = look.size ?? 28
    const style: Look = {
      color: look.color ?? c.text,
      textAlign: align,
      fontWeight: look.bold ? 'bold' : undefined,
      fontStyle: look.italic ? 'italic' : undefined,
    }
    return (
      <View
        style={{
          flex: 1,
          alignItems: place[align],
          justifyContent: stand[look.valign ?? (middle ? 'middle' : 'top')],
        }}
      >
        {look.bullets ? (
          <Points bullets={text.split('\n').filter((l) => l.trim())} c={c} size={size} />
        ) : (
          <Say size={size} style={style}>
            {text}
          </Say>
        )}
      </View>
    )
  }
  switch (of.type) {
    case 'text':
      return <View style={box}>{words(of.text, of)}</View>
    case 'image':
      return <Side version={version} path={of.image} alt={of.alt} style={box} />
    case 'diagram':
      return (
        <View style={box}>
          <DiagramOf version={version} id={of.diagram} page={of.page} />
        </View>
      )
    case 'table':
      return (
        <View style={box}>
          <Table rows={of.rows} size={of.size ?? 20} c={c} />
        </View>
      )
    case 'shape': {
      if (of.shape === 'line')
        return (
          <View style={[box, { justifyContent: 'center' }]}>
            <View
              style={{
                height: Math.max(2, Math.min(of.h, 4)),
                backgroundColor: of.line ?? of.fill ?? c.line,
              }}
            />
          </View>
        )
      const radius = { rect: 0, 'round-rect': 12, ellipse: Math.max(of.w, of.h) }[of.shape]
      return (
        <View
          style={[
            box,
            {
              borderRadius: radius,
              backgroundColor: of.fill,
              borderWidth: of.line ? 2 : 0,
              borderColor: of.line,
              padding: of.text ? 8 : 0,
            },
          ]}
        >
          {!!of.text && words(of.text, of, true)}
        </View>
      )
    }
    default:
      return null
  }
}

/** What a layout is made of. Each part stands where the layout has it, or in the box it was moved to. */
function Parts({ slide, version, c }: { slide: Slide; version: Version; c: Palette }) {
  const moved = slide.boxes && Object.keys(slide.boxes).length ? slide.boxes : undefined
  const part = (name: string, view: ReactNode, style?: ViewStyle) => {
    if (!moved) return <View style={style}>{view}</View>
    const box = moved[name]
    return (
      box && (
        <View
          style={{ position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h }}
        >
          {view}
        </View>
      )
    )
  }
  const bold = (size: number): Look => ({
    color: c.text,
    fontWeight: 'bold',
    lineHeight: size * 1.18,
    letterSpacing: -size * 0.012,
  })
  const title = (text?: string) =>
    text !== undefined &&
    part(
      'title',
      <Say size={50} style={bold(50)}>
        {text}
      </Say>,
      { minHeight: 115, justifyContent: 'center', marginBottom: 20 },
    )
  const muted = (size: number, text: string, center?: boolean) => (
    <Say size={size} style={{ color: c.muted, textAlign: center ? 'center' : undefined }}>
      {text}
    </Say>
  )
  const column = (name: string, of: Column) =>
    part(
      name,
      <View style={{ gap: 14 }}>
        {!!of.heading && (
          <Say size={36} style={bold(36)}>
            {of.heading}
          </Say>
        )}
        {!!of.text && (
          <Say size={32} style={{ color: c.text }}>
            {of.text}
          </Say>
        )}
        {of.bullets && <Points bullets={of.bullets} c={c} />}
      </View>,
      { flex: 1 },
    )
  const fill = { flex: 1 } as const
  switch (slide.layout) {
    case 'title':
    case 'section': {
      const size = slide.layout === 'title' ? 71 : 60
      return (
        <View style={[fill, !moved && { justifyContent: 'center', gap: 20 }]}>
          {!moved && <View style={{ width: 102, height: 8, backgroundColor: c.accent }} />}
          {part(
            'title',
            <Say size={size} style={bold(size)}>
              {slide.title}
            </Say>,
          )}
          {slide.subtitle !== undefined && part('subtitle', muted(36, slide.subtitle))}
        </View>
      )
    }
    case 'bullets':
      return (
        <View style={fill}>
          {title(slide.title)}
          <View
            style={moved ? StyleSheet.absoluteFill : { flex: 1, flexDirection: 'row', gap: 38 }}
          >
            {part('bullets', <Points bullets={slide.bullets} c={c} />, fill)}
            {slide.image
              ? part('image', <Side version={version} path={slide.image} alt={slide.alt} />, fill)
              : slide.diagram
                ? part(
                    'diagram',
                    <DiagramOf version={version} id={slide.diagram} page={slide.page} />,
                    fill,
                  )
                : null}
          </View>
        </View>
      )
    case 'two-column':
      return (
        <View style={fill}>
          {title(slide.title)}
          <View
            style={moved ? StyleSheet.absoluteFill : { flex: 1, flexDirection: 'row', gap: 38 }}
          >
            {column('left', slide.left)}
            {column('right', slide.right)}
          </View>
        </View>
      )
    case 'image':
    case 'diagram':
      return (
        <View style={fill}>
          {title(slide.title)}
          {slide.layout === 'image'
            ? part('image', <Side version={version} path={slide.image} alt={slide.alt} />, fill)
            : part(
                'diagram',
                <DiagramOf version={version} id={slide.diagram} page={slide.page} />,
                fill,
              )}
          {slide.caption !== undefined &&
            part('caption', muted(21, slide.caption, true), { marginTop: 14 })}
        </View>
      )
    case 'quote':
      return (
        <View
          style={[fill, !moved && { justifyContent: 'center', gap: 28, paddingHorizontal: 51 }]}
        >
          {part(
            'quote',
            <Say
              size={53}
              style={{ color: c.text, fontStyle: 'italic', textAlign: moved ? 'left' : 'center' }}
            >
              {`“${slide.quote}”`}
            </Say>,
          )}
          {slide.attribution !== undefined &&
            part('attribution', muted(28, `— ${slide.attribution}`, !moved))}
        </View>
      )
    case 'stats':
      return (
        <View style={fill}>
          {title(slide.title)}
          {part(
            'stats',
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
              {slide.stats.map(({ value, label }, i) => (
                <View key={i} style={{ flex: 1, gap: 8, alignItems: 'center' }}>
                  <Say size={78} style={{ ...bold(78), color: c.accent, textAlign: 'center' }}>
                    {value}
                  </Say>
                  {!!label && muted(28, label, true)}
                </View>
              ))}
            </View>,
            fill,
          )}
        </View>
      )
    case 'table':
      return (
        <View style={fill}>
          {title(slide.title)}
          {part(
            'table',
            <Table
              rows={[slide.columns, ...slide.rows]}
              size={slide.rows.length > 10 ? 20 : 25}
              c={c}
            />,
          )}
        </View>
      )
    default:
      return null
  }
}

/** One slide, laid out at the deck's own size and scaled to this width as one. */
const One = memo(function One({
  deck,
  slide,
  version,
  width,
}: {
  deck: Content
  slide: Slide
  version: Version
  width: number
}) {
  const size = sizeOf(deck)
  const c = palettes[deck.theme ?? 'light'] ?? palettes.light
  const moved = slide.boxes && Object.keys(slide.boxes).length
  return (
    <View
      style={{ width, height: (width * size.height) / size.width, backgroundColor: c.background }}
    >
      <View
        style={{
          ...size,
          overflow: 'hidden',
          transformOrigin: 'top left',
          transform: [{ scale: width / size.width }],
        }}
      >
        <View style={moved ? StyleSheet.absoluteFill : styles.inside}>
          <Parts slide={slide} version={version} c={c} />
        </View>
        {slide.elements?.map((of, i) => (
          <Element key={i} of={of} version={version} c={c} />
        ))}
      </View>
    </View>
  )
})

/** The deck on the whole screen, one slide at a time; turned, a slide fills a phone held sideways. */
function Show({
  deck,
  version,
  from,
  close,
}: {
  deck: Content
  version: Version
  from: number
  close: () => void
}) {
  const { width, height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  const size = sizeOf(deck)
  const turned = height > width
  const [long, short] = turned ? [height, width] : [width, height]
  const wide = Math.min(long, (short * size.width) / size.height)
  const tall = (wide * size.height) / size.width
  return (
    <Modal
      visible
      animationType="fade"
      onRequestClose={close}
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
    >
      <StatusBar barStyle="light-content" />
      <View style={{ flex: 1, backgroundColor: '#000000' }}>
        <FlatList
          horizontal={!turned}
          pagingEnabled
          initialScrollIndex={from}
          getItemLayout={(_, index) => ({ length: long, offset: long * index, index })}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          data={deck.slides}
          keyExtractor={(_, i) => String(i)}
          renderItem={({ item }) => (
            <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
              <View
                style={{
                  width: wide,
                  height: tall,
                  transform: turned ? [{ rotate: '90deg' }] : [],
                }}
              >
                <One deck={deck} slide={item} version={version} width={wide} />
              </View>
            </View>
          )}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={say('Close')}
          hitSlop={10}
          onPress={close}
          style={[styles.close, { top: top + 6 }]}
        >
          <Icon name="close" size={20} color="#ffffff" />
        </Pressable>
      </View>
    </Modal>
  )
}

/** A deck: its slides one under the other, and shown full at a tap. */
export function Deck({ version, text }: { version: Version; text: string }) {
  const t = useTheme()
  const { top } = useEdges()
  const { bottom } = useSafeAreaInsets()
  const deck = useMemo(() => readDeck(text), [text])
  const width = Math.min(useWindowDimensions().width, 760) - 32
  const [at, setAt] = useState(0)
  const [showing, setShowing] = useState<number | null>(null)
  if (!deck) return <Nothing state="empty" words={say('These slides could not be read')} />
  const size = sizeOf(deck)
  const step = (width * size.height) / size.width + 14
  const count = deck.slides.length
  return (
    <View style={{ flex: 1, backgroundColor: t.page }}>
      <FlatList
        data={deck.slides}
        keyExtractor={(_, i) => String(i)}
        getItemLayout={(_, index) => ({ length: step, offset: step * index, index })}
        initialNumToRender={4}
        windowSize={5}
        scrollEventThrottle={32}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement: room } }) => {
          const end = contentOffset.y + room.height >= contentSize.height - 4
          setAt(end ? count - 1 : Math.max(0, Math.round(contentOffset.y / step)))
        }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          alignItems: 'center',
          paddingTop: top + 8,
          paddingBottom: bottom + 96,
        }}
        renderItem={({ item, index }) => (
          <Press
            dip={0.99}
            accessibilityLabel={say('Slide {n} of {all}', { n: index + 1, all: count })}
            onPress={() => setShowing(index)}
            style={[styles.slide, { borderColor: t.line2 }]}
          >
            <One deck={deck} slide={item} version={version} width={width} />
          </Press>
        )}
      />
      <View pointerEvents="box-none" style={[styles.foot, { bottom: Math.max(bottom, 12) + 2 }]}>
        <Glass over style={styles.pill}>
          <T style={{ fontSize: 14.5, lineHeight: 20, fontWeight: '500', color: t.ink }}>
            {say('Slide {n} of {all}', { n: at + 1, all: count })}
          </T>
          <Press
            onPress={() => setShowing(at)}
            style={[styles.play, { backgroundColor: t.blueBg }]}
          >
            <Icon name="play" size={17} color={t.blue} />
            <T style={{ fontSize: 14.5, lineHeight: 20, fontWeight: '600', color: t.blue }}>
              {say('Present')}
            </T>
          </Press>
        </Glass>
      </View>
      {showing !== null && (
        <Show deck={deck} version={version} from={showing} close={() => setShowing(null)} />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  inside: { flex: 1, paddingTop: 51, paddingHorizontal: 77, paddingBottom: 64 },
  slide: {
    marginBottom: 14,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  foot: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: {
    height: 46,
    gap: 12,
    paddingLeft: 18,
    paddingRight: 6,
    borderRadius: 23,
    flexDirection: 'row',
    alignItems: 'center',
  },
  play: {
    height: 34,
    gap: 5,
    paddingHorizontal: 12,
    borderRadius: 17,
    flexDirection: 'row',
    alignItems: 'center',
  },
  close: {
    position: 'absolute',
    right: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
})
