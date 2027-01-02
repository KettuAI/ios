import { LegendList } from '@legendapp/list/react-native'
import { cellName, columnName, shownSheetIndex } from '@shared/artifact-sheet'
import * as Clipboard from 'expo-clipboard'
import { memo, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Formulas } from '@/core/artifact/formula'
import { gridOf, readBook, type Grid } from '@/core/artifact/sheet'
import { Icon } from '@/design/Icon'
import { Press, T, tick } from '@/design/parts'
import { MONO, useTheme } from '@/design/theme'
import { toast } from '@/design/Toast'
import { t as say } from '@/i18n'
import { Nothing } from '../Page'
import { useEdges } from '../place'

const NUMBERS = 38
const HEAD = 28
interface At {
  row: number
  column: number
}

const Cells = memo(function Cells({
  grid,
  row,
  from,
  to,
  picked,
  pick,
}: {
  grid: Grid
  row: number
  from: number
  to: number
  picked: number | null
  pick: (at: At) => void
}) {
  const t = useTheme()
  const height = grid.rows[row]!
  return Array.from({ length: to - from }, (_, i) => {
    const column = from + i
    if (!grid.columns[column]) return null
    const cell = grid.cell(row, column)
    const width = cell
      ? grid.lefts[Math.min(column + cell.wide, grid.columns.length)]! - grid.lefts[column]!
      : grid.columns[column]!
    const tall =
      cell && cell.tall > 1
        ? grid.rows.slice(row, row + cell.tall).reduce((sum, h) => sum + h, 0)
        : height
    const { style = {} } = cell ?? {}
    const on = picked === column
    const align = style.align ?? (cell?.number ? 'right' : 'left')
    return (
      <Pressable
        key={column}
        onPress={() => pick({ row, column })}
        style={[
          styles.cell,
          {
            left: grid.lefts[column],
            width,
            height: tall,
            borderColor: t.line,
            backgroundColor: on
              ? t.blueBg
              : (style.fill ?? (cell && tall > height ? t.bg : undefined)),
            justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[
              style.valign ?? 'middle'
            ] as 'center',
          },
          on && { boxShadow: `inset 0 0 0 2px ${t.on}` },
        ]}
      >
        {!!cell?.text && (
          <T
            lines={style.wrap ? undefined : 1}
            style={{
              fontSize: Math.min((style.size ?? 10.5) * 1.333, 30),
              color: style.color ?? (style.fill ? '#1f1f1f' : t.ink),
              textAlign: align,
              fontVariant: ['tabular-nums'],
              fontWeight: style.bold ? '600' : undefined,
              fontStyle: style.italic ? 'italic' : undefined,
              textDecorationLine: style.underline
                ? 'underline'
                : style.strike
                  ? 'line-through'
                  : undefined,
            }}
          >
            {cell.text}
          </T>
        )}
      </Pressable>
    )
  })
})

/** A row: its cells, with its number and what is frozen staying at the left. */
const Line = memo(function Line({
  grid,
  row,
  x,
  picked,
  pick,
}: {
  grid: Grid
  row: number
  x: SharedValue<number>
  picked: number | null
  pick: (at: At) => void
}) {
  const t = useTheme()
  const stays = useAnimatedStyle(() => ({ transform: [{ translateX: Math.max(x.value, 0) }] }))
  const held = grid.freeze.columns
  return (
    <View style={{ width: NUMBERS + grid.width, height: grid.rows[row] }}>
      <View style={styles.cells}>
        <Cells
          grid={grid}
          row={row}
          from={held}
          to={grid.columns.length}
          picked={picked}
          pick={pick}
        />
      </View>
      <Animated.View style={[styles.stays, stays]}>
        <View
          style={[
            styles.number,
            { backgroundColor: t.sub, borderColor: t.line, borderRightColor: t.line2 },
          ]}
        >
          <T style={[styles.letter, { color: t.ink3 }]}>{row + 1}</T>
        </View>
        {held > 0 && (
          <View style={{ width: grid.lefts[held], backgroundColor: t.bg }}>
            <Cells grid={grid} row={row} from={0} to={held} picked={picked} pick={pick} />
          </View>
        )}
      </Animated.View>
    </View>
  )
})

/** A workbook to read: one sheet at a time, its letters and numbers staying in view. */
export function Sheet({ text }: { text: string }) {
  const t = useTheme()
  const { top } = useEdges()
  const { bottom } = useSafeAreaInsets()
  const book = useMemo(() => readBook(text), [text])
  const [asked, setAsked] = useState(0)
  const [picked, setPicked] = useState<At>({ row: 0, column: 0 })
  const x = useSharedValue(0)
  const scrolls = useAnimatedScrollHandler((e) => {
    x.value = e.contentOffset.x
  })
  const index = book ? shownSheetIndex(book.sheets, asked) : 0
  const sheet = book?.sheets[index]
  const formulas = useMemo(() => book && new Formulas(book), [book])
  const grid = useMemo(
    () => book && sheet && formulas && gridOf(book, sheet, formulas),
    [book, sheet, formulas],
  )
  const moves = useAnimatedStyle(() => ({ transform: [{ translateX: Math.max(x.value, 0) }] }))
  if (!grid || !book)
    return <Nothing state="empty" words={say('This workbook could not be read')} />
  const cell = grid.cell(picked.row, picked.column)
  const inside = cell?.formula ?? cell?.text ?? ''
  const tabs = book.sheets.map((s, i) => ({ ...s, i })).filter((s) => !s.hidden)
  const held = grid.freeze.rows
  return (
    <View style={{ flex: 1, paddingTop: top + 2, backgroundColor: t.bg }}>
      <View style={[styles.bar, { backgroundColor: t.sub }]}>
        <T style={[styles.address, { color: t.ink2 }]}>
          {cellName({ row: picked.row, col: picked.column })}
        </T>
        <T lines={1} style={[styles.inside, { color: t.ink }]}>
          {inside}
        </T>
        {!!inside && (
          <Press
            hitSlop={8}
            accessibilityLabel={say('Copy')}
            onPress={() => void Clipboard.setStringAsync(inside).then(() => toast(say('Copied')))}
            style={styles.copy}
          >
            <Icon name="copy" size={17} color={t.ink2} />
          </Press>
        )}
      </View>
      <Animated.ScrollView
        horizontal
        bounces={false}
        scrollEventThrottle={16}
        onScroll={scrolls}
        showsHorizontalScrollIndicator={false}
        style={[styles.grid, { borderColor: t.line }]}
      >
        <View style={{ width: NUMBERS + grid.width }}>
          <View style={[styles.head, { backgroundColor: t.sub, borderColor: t.line2 }]}>
            {grid.columns.map(
              (width, column) =>
                width > 0 && (
                  <View
                    key={column}
                    style={[
                      styles.column,
                      { left: NUMBERS + grid.lefts[column]!, width, borderColor: t.line2 },
                    ]}
                  >
                    <T style={[styles.letter, { color: t.ink3 }]}>{columnName(column)}</T>
                  </View>
                ),
            )}
            <Animated.View
              style={[
                styles.corner,
                moves,
                { width: NUMBERS, backgroundColor: t.sub, borderColor: t.line2 },
              ]}
            />
          </View>
          {Array.from({ length: held }, (_, row) => (
            <Line
              key={row}
              grid={grid}
              row={row}
              x={x}
              picked={picked.row === row ? picked.column : null}
              pick={setPicked}
            />
          ))}
          <LegendList
            key={index}
            data={grid.rows.slice(held).map((_, i) => i + held)}
            keyExtractor={String}
            extraData={picked}
            estimatedItemSize={30}
            getFixedItemSize={(row) => grid.rows[row]}
            bounces={false}
            renderItem={({ item: row }) => (
              <Line
                grid={grid}
                row={row}
                x={x}
                picked={picked.row === row ? picked.column : null}
                pick={setPicked}
              />
            )}
            contentContainerStyle={{ paddingBottom: tabs.length > 1 ? 24 : bottom + 90 }}
            style={{ flex: 1 }}
          />
        </View>
      </Animated.ScrollView>
      {tabs.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[styles.tabs, { borderColor: t.line, height: 54 + bottom }]}
          contentContainerStyle={{ gap: 6, paddingTop: 10, paddingHorizontal: 16 }}
        >
          {tabs.map(({ i, name }) => (
            <Press
              key={i}
              accessibilityState={{ selected: i === index }}
              onPress={() => {
                tick()
                setAsked(i)
                setPicked({ row: 0, column: 0 })
              }}
              style={[styles.tab, i === index && { backgroundColor: t.selected }]}
            >
              <T
                style={{
                  fontSize: 14,
                  lineHeight: 20,
                  fontWeight: i === index ? '600' : undefined,
                  color: i === index ? t.ink : t.ink2,
                }}
              >
                {name}
              </T>
            </Press>
          ))}
        </ScrollView>
      )}
    </View>
  )
}

const LINE = StyleSheet.hairlineWidth
const styles = StyleSheet.create({
  bar: {
    height: 42,
    gap: 12,
    marginHorizontal: 16,
    marginBottom: 13,
    paddingLeft: 14,
    paddingRight: 6,
    borderRadius: 14,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
  },
  address: { minWidth: 26, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  inside: { flex: 1, fontFamily: MONO, fontSize: 13, lineHeight: 20 },
  copy: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  grid: { flex: 1, borderTopWidth: LINE },
  head: { height: HEAD, borderBottomWidth: LINE },
  column: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRightWidth: LINE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  corner: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRightWidth: LINE },
  letter: { fontSize: 12.5, lineHeight: 17, fontVariant: ['tabular-nums'] },
  cells: { position: 'absolute', left: NUMBERS, top: 0 },
  stays: { position: 'absolute', left: 0, top: 0, bottom: 0, flexDirection: 'row' },
  number: {
    width: NUMBERS,
    borderRightWidth: LINE,
    borderBottomWidth: LINE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cell: {
    position: 'absolute',
    top: 0,
    paddingHorizontal: 10,
    borderRightWidth: LINE,
    borderBottomWidth: LINE,
    overflow: 'hidden',
  },
  tabs: { flexGrow: 0, borderTopWidth: LINE },
  tab: { height: 34, paddingHorizontal: 16, borderRadius: 17, justifyContent: 'center' },
})
