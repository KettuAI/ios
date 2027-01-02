import { useState, type ReactNode } from 'react'
import { ScrollView, StyleSheet, TextInput, View } from 'react-native'
import type { ConfigOption } from '@shared/config-option'
import { choiceName, isOpenMode } from '@/core/options'
import { pickPictures, type Picked, type Source } from '@/core/pictures'
import { Icon, type IconName } from '@/design/Icon'
import { AgentMark, Press, RowPress, T, tick } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { plain, useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say, type Text } from '@/i18n'

type Set = (optionId: string, value: string | boolean) => void

/** A line to pick in a drawer. */
export function PickRow({
  icon,
  name,
  note,
  on,
  bad,
  end,
  onPress,
}: {
  icon?: ReactNode
  name: string
  note?: string
  on?: boolean
  bad?: boolean
  end?: ReactNode
  onPress: () => void
}) {
  const t = useTheme()
  return (
    <RowPress
      accessibilityState={{ selected: !!on }}
      onPress={() => {
        tick()
        onPress()
      }}
      style={[styles.row, on && { backgroundColor: t.sub }]}
    >
      {icon}
      <View style={{ flex: 1 }}>
        <T lines={1} style={{ fontSize: 16, lineHeight: 22, color: bad ? t.badInk : t.ink }}>
          {name}
        </T>
        {!!note && (
          <T lines={2} style={{ fontSize: 13, lineHeight: 18, color: t.ink2 }}>
            {note}
          </T>
        )}
      </View>
      {end}
      {on && <Icon name="check" size={18} color={t.blue} />}
    </RowPress>
  )
}

const modeIcons: [RegExp, IconName][] = [
  [/bypass|full|danger|yolo/i, 'alert'],
  [/plan/i, 'check-list'],
  [/edit/i, 'edit'],
  [/auto/i, 'sparkles'],
  [/read/i, 'eye'],
]
const modeIcon = (value: string): IconName =>
  modeIcons.find(([pattern]) => pattern.test(value))?.[1] ?? 'shield'

/** How much the agent may do without asking. */
export function pickMode(option: ConfigOption, set: Set): void {
  const all = option.choices ?? []
  const safe = all.filter((c) => !isOpenMode(c.value))
  const open = all.filter((c) => isOpenMode(c.value))
  showSheet((close) => {
    const row = (c: (typeof all)[number]) => {
      const bad = isOpenMode(c.value)
      return (
        <PickRow
          key={c.value}
          icon={<Ink name={modeIcon(c.value)} bad={bad} />}
          name={choiceName(option, c)}
          on={c.value === option.value}
          bad={bad}
          onPress={() => {
            set(option.id, c.value)
            close()
          }}
        />
      )
    }
    return (
      <>
        <SheetHead title={say('Permissions')} close={close} />
        <View style={styles.list}>{safe.map(row)}</View>
        {open.length > 0 && (
          <>
            <Rule />
            <View style={styles.list}>{open.map(row)}</View>
          </>
        )}
      </>
    )
  })
}
function Ink({ name, bad }: { name: IconName; bad?: boolean }) {
  const t = useTheme()
  return <Icon name={name} size={21} color={bad ? t.badInk : t.ink} />
}
function Rule() {
  const t = useTheme()
  return <View style={[styles.rule, { backgroundColor: t.line2 }]} />
}

/** The app's own switch, the same on the three systems. */
export function Switch({
  on,
  onChange,
  label,
  small,
}: {
  on: boolean
  onChange: (on: boolean) => void
  label: string
  /** For a line among others, such as in the model panel. */
  small?: boolean
}) {
  const t = useTheme()
  return (
    <Press
      dip={1}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      hitSlop={8}
      onPress={() => {
        tick()
        onChange(!on)
      }}
      style={[
        styles.switch,
        small && styles.small,
        { backgroundColor: on ? t.on : t.track, alignItems: on ? 'flex-end' : 'flex-start' },
      ]}
    >
      <View style={[styles.knob, small && styles.smallKnob]} />
    </Press>
  )
}

const sources: [Source, IconName, Text][] = [
  ['photos', 'image', 'Photos'],
  ['camera', 'camera-01', 'Camera'],
]
/** What can go with a message. */
export function pickMore(add: (pictures: Picked[]) => void): void {
  const from = (source: Source) =>
    void pickPictures(source).then(
      (made) => (made ? made.length && add(made) : toast(say('The camera is not allowed'), true)),
      failed(say('No picture was added')),
    )
  showSheet((close) => (
    <>
      <SheetHead title={say('Add')} close={close} />
      <View style={styles.list}>
        {sources.map(([source, icon, name]) => (
          <PickRow
            key={source}
            icon={<Ink name={icon} />}
            name={say(name)}
            onPress={() => {
              close()
              // The system shows its own page only once the drawer is out of the way.
              setTimeout(() => from(source), 320)
            }}
          />
        ))}
      </View>
    </>
  ))
}

export interface MenuItem {
  icon: IconName
  name: string
  bad?: boolean
  onPress: () => void
}
export function showMenu(title: string, groups: MenuItem[][]): void {
  showSheet((close) => (
    <>
      <SheetHead title={title} close={close} />
      {groups.map((items, i) => (
        <View key={i}>
          {i > 0 && <Rule />}
          <View style={styles.list}>
            {items.map(({ icon, name, bad, onPress }) => (
              <PickRow
                key={name}
                icon={<Ink name={icon} bad={bad} />}
                name={name}
                bad={bad}
                onPress={() => {
                  close()
                  setTimeout(onPress, 300)
                }}
              />
            ))}
          </View>
        </View>
      ))}
    </>
  ))
}

/** Asks once more before what cannot be taken back. */
export function confirm(title: string, text: string, action: string, run: () => void): void {
  showSheet((close) => <Confirm {...{ title, text, action, run, close }} />)
}
function Confirm({
  title,
  text,
  action,
  run,
  close,
}: {
  title: string
  text: string
  action: string
  run: () => void
  close: () => void
}) {
  const t = useTheme()
  return (
    <>
      <SheetHead title={title} close={close} />
      <T
        style={{
          paddingHorizontal: 22,
          paddingBottom: 16,
          fontSize: 15,
          lineHeight: 22,
          color: t.ink2,
        }}
      >
        {text}
      </T>
      <Press
        onPress={() => {
          close()
          run()
        }}
        style={[styles.big, { backgroundColor: t.badBg }]}
      >
        <T style={{ fontSize: 16, fontWeight: '600', color: t.badInk }}>{action}</T>
      </Press>
    </>
  )
}
/** One line to write, such as a new name. */
export function askText(title: string, was: string, done: (text: string) => void): void {
  showSheet((close) => <Line {...{ title, was, done, close }} />)
}
function Line({
  title,
  was,
  done,
  close,
}: {
  title: string
  was: string
  done: (text: string) => void
  close: () => void
}) {
  const t = useTheme()
  const [text, setText] = useState(was)
  const go = () => {
    close()
    if (text.trim() && text.trim() !== was) done(text.trim())
  }
  return (
    <>
      <SheetHead title={title} close={close} />
      <TextInput
        value={text}
        onChangeText={setText}
        autoFocus
        selectTextOnFocus
        returnKeyType="done"
        onSubmitEditing={go}
        selectionColor={t.blue}
        style={[styles.line, plain, { color: t.ink, backgroundColor: t.sub }]}
      />
      <Press onPress={go} style={[styles.big, { backgroundColor: t.blueBg }]}>
        <T style={{ fontSize: 16, fontWeight: '600', color: t.blue }}>{say('Save')}</T>
      </Press>
    </>
  )
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 12 },
  row: {
    minHeight: 46,
    gap: 11,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
  },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 6, marginHorizontal: 20 },
  switch: { width: 50, height: 30, padding: 3, borderRadius: 15 },
  small: { width: 36, height: 22, padding: 2, borderRadius: 7.5 },
  smallKnob: { width: 18, height: 18, borderRadius: 5.5 },
  knob: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
  },
  big: {
    height: 50,
    marginHorizontal: 16,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: {
    height: 50,
    marginHorizontal: 16,
    marginBottom: 14,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderCurve: 'continuous',
    fontSize: 16,
  },
})
